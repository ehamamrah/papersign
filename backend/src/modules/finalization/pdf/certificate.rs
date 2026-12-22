//! The audit certificate appended to every signed PDF (one or more A4 pages).

use lopdf::{Document, Object, ObjectId, dictionary};
use time::OffsetDateTime;

use super::{
    font::{EmbeddedFont, FontKind, FontSet},
    stamp::wrap,
    writer::{self, Content, Rgb},
};
use crate::modules::documents::RecipientStatus;
use crate::platform::timefmt;

const PAGE_W: f64 = 595.28;
const PAGE_H: f64 = 841.89;
const MARGIN_X: f64 = 48.0;
const MARGIN_TOP: f64 = 52.0;
const MARGIN_BOTTOM: f64 = 64.0;
const CONTENT_W: f64 = PAGE_W - 2.0 * MARGIN_X;

const ACCENT: Rgb = Rgb::hex(0x2B59C3);
const DARK: Rgb = Rgb::hex(0x111827);
const MUTED: Rgb = Rgb::hex(0x6B7280);
const BORDER: Rgb = Rgb::hex(0xE5E7EB);
const SHADE: Rgb = Rgb::hex(0xF3F4F6);
const GREEN: Rgb = Rgb::hex(0x047857);
const RED: Rgb = Rgb::hex(0xB91C1C);

pub struct CertificateData {
    pub document_id: i64,
    pub title: String,
    pub file_name: String,
    pub page_count: i32,
    pub owner_name: String,
    pub owner_email: String,
    pub sent_at: Option<OffsetDateTime>,
    pub completed_at: Option<OffsetDateTime>,
    pub sequential: bool,
    pub original_sha256: String,
    pub signers: Vec<SignerInfo>,
    pub events: Vec<EventInfo>,
}

pub struct SignerInfo {
    pub name: String,
    pub email: String,
    pub status: RecipientStatus,
    pub signing_order: i32,
    pub sent_at: Option<OffsetDateTime>,
    pub viewed_at: Option<OffsetDateTime>,
    pub signed_at: Option<OffsetDateTime>,
    pub ip: Option<String>,
    pub user_agent: Option<String>,
}

pub struct EventInfo {
    pub at: OffsetDateTime,
    pub action: String,
    pub actor_name: Option<String>,
    pub actor_email: Option<String>,
    pub ip: Option<String>,
    pub metadata: serde_json::Value,
}

fn fmt(t: Option<OffsetDateTime>) -> String {
    t.map(timefmt::human).unwrap_or_else(|| "-".into())
}

fn action_label(action: &str) -> &str {
    match action {
        "document_created" => "Document uploaded",
        "document_sent" => "Sent for signature",
        "document_voided" => "Voided",
        "document_completed" => "All parties signed",
        "email_sent" => "Signing request emailed",
        "reminder_sent" => "Reminder emailed",
        "recipient_viewed" => "Viewed the document",
        "recipient_signed" => "Signed",
        "recipient_declined" => "Declined",
        "signed_file_generated" => "Signed PDF generated",
        other => other,
    }
}

/// Lays out content top-down, starting new pages as needed.
struct Layout<'a> {
    fonts: &'a mut FontSet,
    pages: Vec<Content>,
    y: f64,
}

impl<'a> Layout<'a> {
    fn new(fonts: &'a mut FontSet) -> Self {
        let mut l = Self {
            fonts,
            pages: Vec::new(),
            y: 0.0,
        };
        l.new_page();
        l
    }

    fn new_page(&mut self) {
        self.pages.push(Content::new());
        self.y = PAGE_H - MARGIN_TOP;
    }

    fn page(&mut self) -> &mut Content {
        self.pages.last_mut().expect("at least one page")
    }

    fn ensure(&mut self, height: f64) -> bool {
        if self.y - height < MARGIN_BOTTOM {
            self.new_page();
            true
        } else {
            false
        }
    }

    fn font(&mut self, kind: FontKind) -> &mut EmbeddedFont {
        self.fonts.get(kind)
    }

    fn text(&mut self, kind: FontKind, size: f64, color: Rgb, x: f64, baseline: f64, text: &str) {
        let Self { fonts, pages, .. } = self;
        let page = pages.last_mut().expect("page");
        page.save().fill_color(color);
        page.text(fonts, kind, size, x, baseline, text);
        page.restore();
    }

    /// Wrapped paragraph at the cursor; returns nothing, advances the cursor.
    fn paragraph(&mut self, kind: FontKind, size: f64, color: Rgb, text: &str, width: f64) {
        let lines = wrap(self.font(kind), text, size, width);
        let line_h = size * 1.35;
        for line in lines {
            self.ensure(line_h);
            let baseline = self.y - size;
            self.text(kind, size, color, MARGIN_X, baseline, &line);
            self.y -= line_h;
        }
    }

    fn section(&mut self, title: &str) {
        self.ensure(60.0);
        self.y -= 6.0;
        let baseline = self.y - 13.0;
        self.text(FontKind::Bold, 13.0, DARK, MARGIN_X, baseline, title);
        self.y -= 20.0;
        let y = self.y;
        self.page()
            .save()
            .stroke_color(ACCENT)
            .line_width(1.5)
            .line(MARGIN_X, y, MARGIN_X + 28.0, y)
            .restore();
        self.y -= 12.0;
    }
}

/// A cell: text lines in one font.
struct Cell {
    kind: FontKind,
    size: f64,
    color: Rgb,
    lines: Vec<String>,
}

impl Cell {
    fn height(&self) -> f64 {
        self.lines.len().max(1) as f64 * self.size * 1.3
    }
}

fn cell(
    layout: &mut Layout,
    kind: FontKind,
    size: f64,
    color: Rgb,
    text: &str,
    width: f64,
) -> Cell {
    let lines = wrap(layout.font(kind), text, size, width);
    Cell {
        kind,
        size,
        color,
        lines,
    }
}

/// Draws a row of cells at the cursor (column x offsets given), returns its height.
fn draw_row(layout: &mut Layout, xs: &[f64], cells: &[Cell], pad_y: f64) -> f64 {
    let height = cells.iter().map(Cell::height).fold(0.0, f64::max) + 2.0 * pad_y;
    let top = layout.y;
    for (x, c) in xs.iter().zip(cells) {
        for (i, line) in c.lines.iter().enumerate() {
            let baseline = top - pad_y - c.size - i as f64 * c.size * 1.3 + c.size * 0.15;
            layout.text(c.kind, c.size, c.color, MARGIN_X + x, baseline, line);
        }
    }
    height
}

pub fn render(fonts: &mut FontSet, data: &CertificateData) -> Vec<Content> {
    let mut l = Layout::new(fonts);

    // Header: brand mark, title, explanation.
    let y = l.y;
    l.page()
        .save()
        .fill_color(ACCENT)
        .fill_rect(MARGIN_X, y - 11.0, 11.0, 11.0)
        .restore();
    l.text(
        FontKind::Bold,
        11.0,
        DARK,
        MARGIN_X + 17.0,
        y - 10.0,
        "PaperSign",
    );
    let right = "Certificate of Completion";
    let rw = l.font(FontKind::Regular).width(right, 9.0);
    l.text(
        FontKind::Regular,
        9.0,
        MUTED,
        PAGE_W - MARGIN_X - rw,
        y - 10.0,
        right,
    );
    l.y -= 44.0;
    let baseline = l.y - 22.0;
    l.text(
        FontKind::Bold,
        22.0,
        DARK,
        MARGIN_X,
        baseline,
        "Certificate of Completion",
    );
    l.y -= 32.0;
    l.paragraph(
        FontKind::Regular,
        9.5,
        MUTED,
        "This page is part of the signed document. It records who signed it, when, and from where, \
         and the fingerprint of the original file.",
        CONTENT_W,
    );
    l.y -= 14.0;

    // Summary table.
    let label_w = 120.0;
    let value_w = CONTENT_W - label_w;
    let pages = format!(
        "{} ({} {})",
        data.file_name,
        data.page_count,
        if data.page_count == 1 {
            "page"
        } else {
            "pages"
        }
    );
    let rows: Vec<(&str, String, FontKind)> = vec![
        ("Document", data.title.clone(), FontKind::Bold),
        (
            "Document ID",
            format!("#{}", data.document_id),
            FontKind::Regular,
        ),
        ("Original file", pages, FontKind::Regular),
        (
            "Sender",
            format!("{} <{}>", data.owner_name, data.owner_email),
            FontKind::Regular,
        ),
        ("Sent", fmt(data.sent_at), FontKind::Regular),
        ("Completed", fmt(data.completed_at), FontKind::Regular),
        (
            "Signing order",
            if data.sequential {
                "Sequential"
            } else {
                "Any order"
            }
            .to_string(),
            FontKind::Regular,
        ),
        (
            "Original SHA-256",
            data.original_sha256.clone(),
            FontKind::Mono,
        ),
    ];
    for (label, value, kind) in rows {
        let size = if kind == FontKind::Mono { 8.5 } else { 9.5 };
        let cells = [
            cell(
                &mut l,
                FontKind::Bold,
                8.5,
                MUTED,
                &label.to_uppercase(),
                label_w - 8.0,
            ),
            cell(&mut l, kind, size, DARK, &value, value_w),
        ];
        let h = cells.iter().map(Cell::height).fold(0.0, f64::max) + 12.0;
        l.ensure(h);
        let h = draw_row(&mut l, &[0.0, label_w], &cells, 6.0);
        l.y -= h;
        let y = l.y;
        l.page()
            .save()
            .stroke_color(BORDER)
            .line_width(0.6)
            .line(MARGIN_X, y, PAGE_W - MARGIN_X, y)
            .restore();
    }
    l.y -= 8.0;
    l.paragraph(
        FontKind::Regular,
        7.5,
        MUTED,
        "The SHA-256 fingerprint identifies the exact file that was uploaded for signature. \
         PaperSign also records the fingerprint of this complete signed PDF and includes it in the \
         completion email.",
        CONTENT_W,
    );
    l.y -= 18.0;

    // Signers.
    l.section("Signers");
    for s in &data.signers {
        let detail_rows: Vec<(&str, String)> = vec![
            ("Signing order", s.signing_order.to_string()),
            ("Email sent", fmt(s.sent_at)),
            ("Viewed", fmt(s.viewed_at)),
            ("Signed", fmt(s.signed_at)),
            ("IP address", s.ip.clone().unwrap_or_else(|| "-".into())),
            (
                "User agent",
                s.user_agent.clone().unwrap_or_else(|| "-".into()),
            ),
        ];
        let label_w = 100.0;
        let mut cells: Vec<[Cell; 2]> = Vec::new();
        for (label, value) in &detail_rows {
            cells.push([
                cell(&mut l, FontKind::Regular, 8.5, MUTED, label, label_w - 12.0),
                cell(
                    &mut l,
                    FontKind::Regular,
                    8.5,
                    DARK,
                    value,
                    CONTENT_W - label_w - 12.0,
                ),
            ]);
        }
        let block_h: f64 = 26.0
            + cells
                .iter()
                .map(|c| c.iter().map(Cell::height).fold(0.0, f64::max) + 4.0)
                .sum::<f64>()
            + 14.0;
        l.ensure(block_h);

        // Shaded header with name, email and status badge.
        let top = l.y;
        l.page()
            .save()
            .fill_color(SHADE)
            .fill_rect(MARGIN_X, top - 24.0, CONTENT_W, 24.0)
            .restore();
        l.text(
            FontKind::Bold,
            10.0,
            DARK,
            MARGIN_X + 10.0,
            top - 15.5,
            &s.name,
        );
        let name_w = l.font(FontKind::Bold).width(&s.name, 10.0);
        l.text(
            FontKind::Regular,
            9.0,
            MUTED,
            MARGIN_X + 18.0 + name_w,
            top - 15.5,
            &s.email,
        );
        let (badge, color) = match s.status {
            RecipientStatus::Signed => ("SIGNED", GREEN),
            RecipientStatus::Declined => ("DECLINED", RED),
            other => (other.as_str(), MUTED),
        };
        let badge = badge.to_uppercase();
        let bw = l.font(FontKind::Bold).width(&badge, 8.0);
        l.text(
            FontKind::Bold,
            8.0,
            color,
            PAGE_W - MARGIN_X - 10.0 - bw,
            top - 15.0,
            &badge,
        );
        l.y -= 30.0;

        for row in &cells {
            let h = draw_row(&mut l, &[10.0, 10.0 + label_w], row, 2.0);
            l.y -= h;
        }
        l.y -= 14.0;
    }

    // Audit trail table.
    l.y -= 4.0;
    l.section("Audit trail");
    let cols = [0.0, 108.0, 300.0, 420.0];
    let widths = [102.0, 186.0, 114.0, CONTENT_W - 426.0];
    let header = |l: &mut Layout| {
        let top = l.y;
        l.page()
            .save()
            .fill_color(SHADE)
            .fill_rect(MARGIN_X, top - 18.0, CONTENT_W, 18.0)
            .restore();
        for (x, title) in cols.iter().zip(["TIME (UTC)", "EVENT", "BY", "IP ADDRESS"]) {
            l.text(
                FontKind::Bold,
                7.5,
                MUTED,
                MARGIN_X + x + 5.0,
                top - 12.0,
                title,
            );
        }
        l.y -= 18.0;
    };
    header(&mut l);
    for e in &data.events {
        let mut event = action_label(&e.action).to_string();
        let meta = &e.metadata;
        let get = |k: &str| {
            meta.get(k)
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
        };
        if matches!(e.action.as_str(), "email_sent" | "reminder_sent")
            && let Some(email) = get("recipient_email")
        {
            event.push_str(&format!(
                "\nto {} <{}>",
                get("recipient_name").unwrap_or(""),
                email
            ));
        }
        if let Some(reason) = get("reason") {
            event.push_str(&format!("\nReason: {reason}"));
        }
        if let Some(sha) = get("sha256") {
            event.push_str(&format!("\nSHA-256 {}…", &sha[..sha.len().min(16)]));
        }
        let by = match (&e.actor_name, &e.actor_email) {
            (Some(n), Some(m)) => format!("{n}\n{m}"),
            (Some(n), None) => n.clone(),
            (None, Some(m)) => m.clone(),
            (None, None) => "PaperSign".into(),
        };
        let at = timefmt::human(e.at).trim_end_matches(" UTC").to_string();
        let cells = [
            cell(&mut l, FontKind::Regular, 8.0, DARK, &at, widths[0]),
            cell(&mut l, FontKind::Regular, 8.0, DARK, &event, widths[1]),
            cell(&mut l, FontKind::Regular, 8.0, DARK, &by, widths[2]),
            cell(
                &mut l,
                FontKind::Regular,
                8.0,
                DARK,
                e.ip.as_deref().unwrap_or("-"),
                widths[3],
            ),
        ];
        let h = cells.iter().map(Cell::height).fold(0.0, f64::max) + 10.0;
        if l.ensure(h) {
            header(&mut l);
        }
        let xs: Vec<f64> = cols.iter().map(|x| x + 5.0).collect();
        let h = draw_row(&mut l, &xs, &cells, 5.0);
        l.y -= h;
        let y = l.y;
        l.page()
            .save()
            .stroke_color(BORDER)
            .line_width(0.6)
            .line(MARGIN_X, y, PAGE_W - MARGIN_X, y)
            .restore();
    }

    // Footer on every page, now that the page count is known.
    let Layout {
        fonts, mut pages, ..
    } = l;
    let total = pages.len();
    for (i, page) in pages.iter_mut().enumerate() {
        let footer = format!(
            "PaperSign certificate for document #{}  ·  page {} of {}",
            data.document_id,
            i + 1,
            total
        );
        let w = fonts.get(FontKind::Regular).width(&footer, 7.5);
        page.save()
            .stroke_color(BORDER)
            .line_width(0.6)
            .line(MARGIN_X, 44.0, PAGE_W - MARGIN_X, 44.0)
            .fill_color(MUTED);
        page.text(
            fonts,
            FontKind::Regular,
            7.5,
            (PAGE_W - w) / 2.0,
            30.0,
            &footer,
        );
        page.restore();
    }
    pages
}

/// Appends the certificate pages to the document's root page tree.
pub fn append(
    doc: &mut Document,
    fonts: &mut FontSet,
    data: &CertificateData,
) -> anyhow::Result<()> {
    let pages = render(fonts, data);
    let pages_id: ObjectId = doc.catalog()?.get(b"Pages")?.as_reference()?;
    let font_dict = dictionary! {
        FontSet::resource_name(FontKind::Regular) => fonts.id(FontKind::Regular),
        FontSet::resource_name(FontKind::Bold) => fonts.id(FontKind::Bold),
        FontSet::resource_name(FontKind::Mono) => fonts.id(FontKind::Mono),
    };
    let mut new_ids = Vec::new();
    for content in pages {
        let content_id = writer::add_content_stream(doc, content.into_bytes());
        let media: Vec<Object> = vec![0.into(), 0.into(), PAGE_W.into(), PAGE_H.into()];
        // Box, rotation and resources are set explicitly so nothing is inherited.
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => media.clone(),
            "CropBox" => media,
            "Rotate" => 0,
            "Contents" => content_id,
            "Resources" => dictionary! { "Font" => font_dict.clone() },
        });
        new_ids.push(page_id);
    }
    let root = doc.get_dictionary_mut(pages_id)?;
    let mut kids = root.get(b"Kids")?.as_array()?.clone();
    kids.extend(new_ids.iter().map(|id| Object::Reference(*id)));
    let count = root.get(b"Count").and_then(Object::as_i64).unwrap_or(0) + new_ids.len() as i64;
    root.set("Kids", kids);
    root.set("Count", count);
    Ok(())
}
