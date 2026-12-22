//! Draws submitted field values onto the original pages.
//!
//! Each page's stamp is drawn in display space (the page as shown, `/Rotate`
//! applied, origin bottom-left of the visible box) and mapped into the page's
//! unrotated user space with a single `cm`. The original content is wrapped in
//! `q … Q` so its graphics state can't leak into the stamp.

use std::collections::BTreeMap;

use anyhow::Context;
use lopdf::{Dictionary, Document, Object, ObjectId};

use super::{
    font::{FontKind, FontSet},
    writer::{self, Content, Rgb},
};
use crate::platform::{
    pdf::geometry::{self, PageGeometry, Rect},
    png_data_url,
};

const INK: Rgb = Rgb::hex(0x111827);
const MIN_FONT: f64 = 4.0;
const MAX_FONT: f64 = 14.0;

/// A field value to stamp. Geometry is normalized (top-left origin, displayed page).
pub struct StampField<'a> {
    pub page: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub field_type: &'a str,
    pub value: &'a str,
}

pub fn stamp_all(
    doc: &mut Document,
    fonts: &mut FontSet,
    fields: &[StampField<'_>],
) -> anyhow::Result<()> {
    let pages = geometry::page_ids(doc);
    let mut by_page: BTreeMap<u32, Vec<&StampField>> = BTreeMap::new();
    for f in fields {
        by_page.entry(f.page).or_default().push(f);
    }

    for (page, fields) in by_page {
        let page_id = *pages
            .get(page as usize - 1)
            .with_context(|| format!("page {page} does not exist"))?;
        let geo = PageGeometry::of(doc, page_id)?;

        let mut content = Content::new();
        let mut images: Vec<(String, ObjectId)> = Vec::new();
        let mut used_fonts: Vec<FontKind> = Vec::new();
        content.save().transform(geo.matrix());
        for field in fields {
            let rect = geo.display_rect(field.x, field.y, field.width, field.height);
            match field.field_type {
                "signature" | "initials" => {
                    let png = png_data_url::decode(field.value)
                        .context("stored signature is not a PNG data URL")?;
                    let (id, w, h) = writer::add_png(doc, &png)?;
                    let name = format!("PSImg{}_{}", id.0, id.1);
                    draw_image(&mut content, &name, w, h, rect);
                    images.push((name, id));
                }
                "checkbox" => {
                    if field.value == "true" {
                        draw_check(&mut content, rect);
                    }
                }
                kind => {
                    draw_text(&mut content, fonts, field.value, rect, kind == "text");
                    if !used_fonts.contains(&FontKind::Regular) {
                        used_fonts.push(FontKind::Regular);
                    }
                }
            }
        }
        content.restore();

        add_resources(doc, page_id, &images, &used_fonts, fonts)?;
        attach_content(doc, page_id, content.into_bytes())?;
    }
    Ok(())
}

fn draw_image(content: &mut Content, name: &str, w: u32, h: u32, rect: Rect) {
    let scale = (rect.width / w as f64).min(rect.height / h as f64);
    let (iw, ih) = (w as f64 * scale, h as f64 * scale);
    let x = rect.x + (rect.width - iw) / 2.0;
    let y = rect.y + (rect.height - ih) / 2.0;
    content.image(name, x, y, iw, ih);
}

/// A vector check mark centered in the box (crisp at any zoom, no font needed).
fn draw_check(content: &mut Content, rect: Rect) {
    let side = rect.width.min(rect.height) * 0.8;
    let x0 = rect.x + (rect.width - side) / 2.0;
    let top = rect.top() - (rect.height - side) / 2.0;
    content
        .save()
        .stroke_color(INK)
        .line_width((side * 0.12).max(0.6))
        .round()
        .polyline(&[
            (x0 + side * 0.12, top - side * 0.55),
            (x0 + side * 0.40, top - side * 0.85),
            (x0 + side * 0.90, top - side * 0.15),
        ])
        .restore();
}

fn draw_text(content: &mut Content, fonts: &mut FontSet, text: &str, rect: Rect, multiline: bool) {
    let pad_x = (rect.width * 0.03).min(2.0);
    let pad_y = (rect.height * 0.08).min(1.5);
    let box_w = (rect.width - 2.0 * pad_x).max(1.0);
    let box_h = (rect.height - 2.0 * pad_y).max(1.0);
    let mut size = (rect.height * 0.62).clamp(MIN_FONT, MAX_FONT);
    let font = fonts.get(FontKind::Regular);

    let lines: Vec<String> = if multiline {
        if rect.height > 30.0 {
            size = size.min(11.0);
        }
        // Shrink until the wrapped text fits the box height.
        loop {
            let lines = wrap(font, text, size, box_w);
            let height = lines.len() as f64 * size * 1.2;
            if height <= box_h || size <= MIN_FONT {
                let max_lines = ((box_h / (size * 1.2)).floor() as usize).max(1);
                break truncate_lines(font, lines, max_lines, size, box_w);
            }
            size = (size - 0.5).max(MIN_FONT);
        }
    } else {
        // One line, shrunk until it fits the width.
        let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
        let natural = font.width(&line, 1.0);
        if natural > 0.0 {
            size = size.min(box_w / natural).max(MIN_FONT);
        }
        vec![ellipsize(font, &line, size, box_w)]
    };

    let line_h = size * 1.2;
    let ascent = font.ascent(size);
    let descent = font.descent(size);
    let block_h = (lines.len() as f64 - 1.0) * line_h + ascent + descent;
    // Vertically centered when it fits, top-aligned otherwise.
    let top = if block_h < box_h {
        rect.top() - pad_y - (box_h - block_h) / 2.0
    } else {
        rect.top() - pad_y
    };
    content.save().fill_color(INK);
    for (i, line) in lines.iter().enumerate() {
        let baseline = top - ascent - i as f64 * line_h;
        content.text(
            fonts,
            FontKind::Regular,
            size,
            rect.x + pad_x,
            baseline,
            line,
        );
    }
    content.restore();
}

/// Greedy word wrap; words longer than the line are broken by character.
pub fn wrap(font: &super::font::EmbeddedFont, text: &str, size: f64, max_w: f64) -> Vec<String> {
    let mut lines = Vec::new();
    for paragraph in text.split('\n') {
        let mut line = String::new();
        for word in paragraph.split_whitespace() {
            let candidate = if line.is_empty() {
                word.to_string()
            } else {
                format!("{line} {word}")
            };
            if font.width(&candidate, size) <= max_w {
                line = candidate;
                continue;
            }
            if !line.is_empty() {
                lines.push(std::mem::take(&mut line));
            }
            if font.width(word, size) <= max_w {
                line = word.to_string();
            } else {
                for c in word.chars() {
                    let next = format!("{line}{c}");
                    if font.width(&next, size) > max_w && !line.is_empty() {
                        lines.push(std::mem::take(&mut line));
                        line.push(c);
                    } else {
                        line = next;
                    }
                }
            }
        }
        lines.push(line);
    }
    while lines.len() > 1 && lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }
    lines
}

fn ellipsize(font: &super::font::EmbeddedFont, line: &str, size: f64, max_w: f64) -> String {
    if font.width(line, size) <= max_w {
        return line.to_string();
    }
    let mut out: String = line.to_string();
    while !out.is_empty() && font.width(&format!("{out}…"), size) > max_w {
        out.pop();
    }
    format!("{}…", out.trim_end())
}

fn truncate_lines(
    font: &super::font::EmbeddedFont,
    mut lines: Vec<String>,
    max_lines: usize,
    size: f64,
    max_w: f64,
) -> Vec<String> {
    if lines.len() > max_lines {
        lines.truncate(max_lines);
        if let Some(last) = lines.last_mut() {
            *last = ellipsize(font, &format!("{last}…"), size, max_w);
        }
    }
    lines
}

/// Gives the page its own Resources dictionary (copied from the inherited one)
/// with the stamp's images and fonts added.
fn add_resources(
    doc: &mut Document,
    page_id: ObjectId,
    images: &[(String, ObjectId)],
    used_fonts: &[FontKind],
    fonts: &FontSet,
) -> anyhow::Result<()> {
    let mut resources = geometry::inherited(doc, page_id, b"Resources")
        .and_then(|o| doc.dereference(o).ok())
        .and_then(|(_, o)| o.as_dict().ok().cloned())
        .unwrap_or_default();

    let mut sub = |key: &[u8], entries: Vec<(String, ObjectId)>, doc: &Document| {
        if entries.is_empty() {
            return;
        }
        let mut dict: Dictionary = resources
            .get(key)
            .ok()
            .and_then(|o| doc.dereference(o).ok())
            .and_then(|(_, o)| o.as_dict().ok().cloned())
            .unwrap_or_default();
        for (name, id) in entries {
            dict.set(name.into_bytes(), Object::Reference(id));
        }
        resources.set(key.to_vec(), Object::Dictionary(dict));
    };
    sub(b"XObject", images.to_vec(), doc);
    sub(
        b"Font",
        used_fonts
            .iter()
            .map(|k| (FontSet::resource_name(*k).to_string(), fonts.id(*k)))
            .collect(),
        doc,
    );

    doc.get_dictionary_mut(page_id)?
        .set("Resources", Object::Dictionary(resources));
    Ok(())
}

/// Wraps the existing page content in `q … Q` and appends the stamp after it.
fn attach_content(doc: &mut Document, page_id: ObjectId, stamp: Vec<u8>) -> anyhow::Result<()> {
    let existing: Vec<Object> = match doc.get_dictionary(page_id)?.get(b"Contents") {
        Ok(Object::Reference(id)) => match doc.get_object(*id) {
            Ok(Object::Array(arr)) => arr.clone(),
            _ => vec![Object::Reference(*id)],
        },
        Ok(Object::Array(arr)) => arr.clone(),
        _ => Vec::new(),
    };
    let mut contents = Vec::with_capacity(existing.len() + 3);
    if !existing.is_empty() {
        let open = writer::add_content_stream(doc, b"q\n".to_vec());
        contents.push(Object::Reference(open));
        contents.extend(existing);
        let close = writer::add_content_stream(doc, b"\nQ\n".to_vec());
        contents.push(Object::Reference(close));
    }
    let stamp = writer::add_content_stream(doc, stamp);
    contents.push(Object::Reference(stamp));
    doc.get_dictionary_mut(page_id)?
        .set("Contents", Object::Array(contents));
    Ok(())
}
