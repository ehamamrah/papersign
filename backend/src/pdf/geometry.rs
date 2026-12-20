//! Page boxes and the mapping from the contract's normalized field coordinates
//! (top-left origin, page as displayed with `/Rotate` applied, CR-001) to PDF
//! user space.

use anyhow::{Context, bail};
use lopdf::{Document, Object, ObjectId};

/// A rectangle in display space: origin at the bottom-left of the page as shown,
/// y pointing up, units in points.
#[derive(Debug, Clone, Copy)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub fn top(&self) -> f64 {
        self.y + self.height
    }
}

/// The visible box of a page (CropBox clipped to MediaBox, like pdf.js) and its rotation.
#[derive(Debug, Clone, Copy)]
pub struct PageGeometry {
    pub llx: f64,
    pub lly: f64,
    pub urx: f64,
    pub ury: f64,
    /// 0, 90, 180 or 270 (clockwise, as in `/Rotate`).
    pub rotation: i64,
}

impl PageGeometry {
    pub fn of(doc: &Document, page_id: ObjectId) -> anyhow::Result<Self> {
        let media = inherited(doc, page_id, b"MediaBox")
            .and_then(|o| to_box(doc, o))
            .unwrap_or([0.0, 0.0, 612.0, 792.0]);
        let crop = inherited(doc, page_id, b"CropBox")
            .and_then(|o| to_box(doc, o))
            .unwrap_or(media);
        let mut b = [
            crop[0].max(media[0]),
            crop[1].max(media[1]),
            crop[2].min(media[2]),
            crop[3].min(media[3]),
        ];
        if b[2] - b[0] < 1.0 || b[3] - b[1] < 1.0 {
            b = media;
        }
        if b[2] - b[0] < 1.0 || b[3] - b[1] < 1.0 {
            bail!("page {page_id:?} has an empty MediaBox");
        }
        let rotation = inherited(doc, page_id, b"Rotate")
            .and_then(|o| number(doc, o))
            .map(|r| (r as i64).rem_euclid(360))
            .filter(|r| r % 90 == 0)
            .unwrap_or(0);
        Ok(Self {
            llx: b[0],
            lly: b[1],
            urx: b[2],
            ury: b[3],
            rotation,
        })
    }

    pub fn width(&self) -> f64 {
        self.urx - self.llx
    }

    pub fn height(&self) -> f64 {
        self.ury - self.lly
    }

    fn quarter_turn(&self) -> bool {
        self.rotation == 90 || self.rotation == 270
    }

    pub fn display_width(&self) -> f64 {
        if self.quarter_turn() { self.height() } else { self.width() }
    }

    pub fn display_height(&self) -> f64 {
        if self.quarter_turn() { self.width() } else { self.height() }
    }

    /// `cm` operands mapping display space to unrotated user space.
    pub fn matrix(&self) -> [f64; 6] {
        match self.rotation {
            90 => [0.0, 1.0, -1.0, 0.0, self.urx, self.lly],
            180 => [-1.0, 0.0, 0.0, -1.0, self.urx, self.ury],
            270 => [0.0, -1.0, 1.0, 0.0, self.llx, self.ury],
            _ => [1.0, 0.0, 0.0, 1.0, self.llx, self.lly],
        }
    }

    /// Normalized top-left field geometry → display-space rectangle.
    pub fn display_rect(&self, x: f64, y: f64, width: f64, height: f64) -> Rect {
        let (dw, dh) = (self.display_width(), self.display_height());
        Rect {
            x: x * dw,
            y: dh - (y + height) * dh,
            width: width * dw,
            height: height * dh,
        }
    }
}

/// Reads a page attribute, following the `/Parent` chain for inheritable keys.
pub fn inherited<'a>(doc: &'a Document, page_id: ObjectId, key: &[u8]) -> Option<&'a Object> {
    let mut dict = doc.get_dictionary(page_id).ok()?;
    for _ in 0..64 {
        if let Ok(value) = dict.get(key) {
            return Some(value);
        }
        let parent = dict.get(b"Parent").ok()?.as_reference().ok()?;
        dict = doc.get_dictionary(parent).ok()?;
    }
    None
}

pub fn number(doc: &Document, obj: &Object) -> Option<f64> {
    match doc.dereference(obj).ok()?.1 {
        Object::Integer(i) => Some(*i as f64),
        Object::Real(r) => Some(*r as f64),
        _ => None,
    }
}

fn to_box(doc: &Document, obj: &Object) -> Option<[f64; 4]> {
    let arr = doc.dereference(obj).ok()?.1.as_array().ok()?;
    if arr.len() != 4 {
        return None;
    }
    let v: Vec<f64> = arr.iter().filter_map(|o| number(doc, o)).collect();
    if v.len() != 4 || v.iter().any(|n| !n.is_finite()) {
        return None;
    }
    Some([v[0].min(v[2]), v[1].min(v[3]), v[0].max(v[2]), v[1].max(v[3])])
}

/// Page object ids in order (index 0 = page 1).
pub fn page_ids(doc: &Document) -> Vec<ObjectId> {
    doc.get_pages().into_values().collect()
}

pub fn require_page(doc: &Document, page: usize) -> anyhow::Result<ObjectId> {
    page_ids(doc)
        .get(page.wrapping_sub(1))
        .copied()
        .with_context(|| format!("page {page} does not exist"))
}
