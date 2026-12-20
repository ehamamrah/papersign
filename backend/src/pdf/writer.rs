//! A small PDF content-stream builder plus helpers for streams and images.

use std::{fmt::Write as _, io::Write as _};

use anyhow::Context;
use flate2::{Compression, write::ZlibEncoder};
use lopdf::{Document, Object, ObjectId, Stream, dictionary};

use super::font::{FontKind, FontSet};

#[derive(Clone, Copy)]
pub struct Rgb(pub f64, pub f64, pub f64);

impl Rgb {
    pub const fn hex(v: u32) -> Self {
        Self(
            ((v >> 16) & 0xff) as f64 / 255.0,
            ((v >> 8) & 0xff) as f64 / 255.0,
            (v & 0xff) as f64 / 255.0,
        )
    }
}

fn n(v: f64) -> String {
    let s = format!("{v:.3}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s == "-0" || s.is_empty() {
        "0".into()
    } else {
        s.into()
    }
}

/// Operators for one content stream.
#[derive(Default)]
pub struct Content {
    ops: String,
}

impl Content {
    pub fn new() -> Self {
        Self::default()
    }

    fn op(&mut self, s: &str) -> &mut Self {
        self.ops.push_str(s);
        self.ops.push('\n');
        self
    }

    pub fn save(&mut self) -> &mut Self {
        self.op("q")
    }

    pub fn restore(&mut self) -> &mut Self {
        self.op("Q")
    }

    pub fn transform(&mut self, m: [f64; 6]) -> &mut Self {
        let s = format!(
            "{} {} {} {} {} {} cm",
            n(m[0]),
            n(m[1]),
            n(m[2]),
            n(m[3]),
            n(m[4]),
            n(m[5])
        );
        self.op(&s)
    }

    pub fn fill_color(&mut self, c: Rgb) -> &mut Self {
        let s = format!("{} {} {} rg", n(c.0), n(c.1), n(c.2));
        self.op(&s)
    }

    pub fn stroke_color(&mut self, c: Rgb) -> &mut Self {
        let s = format!("{} {} {} RG", n(c.0), n(c.1), n(c.2));
        self.op(&s)
    }

    pub fn line_width(&mut self, w: f64) -> &mut Self {
        let s = format!("{} w", n(w));
        self.op(&s)
    }

    /// Round caps and joins.
    pub fn round(&mut self) -> &mut Self {
        self.op("1 J 1 j")
    }

    pub fn fill_rect(&mut self, x: f64, y: f64, w: f64, h: f64) -> &mut Self {
        let s = format!("{} {} {} {} re f", n(x), n(y), n(w), n(h));
        self.op(&s)
    }

    pub fn line(&mut self, x1: f64, y1: f64, x2: f64, y2: f64) -> &mut Self {
        let s = format!("{} {} m {} {} l S", n(x1), n(y1), n(x2), n(y2));
        self.op(&s)
    }

    pub fn polyline(&mut self, points: &[(f64, f64)]) -> &mut Self {
        let mut s = String::new();
        for (i, (x, y)) in points.iter().enumerate() {
            let _ = write!(s, "{} {} {} ", n(*x), n(*y), if i == 0 { "m" } else { "l" });
        }
        s.push('S');
        self.op(&s)
    }

    /// Draws `text` with its baseline starting at (x, y).
    pub fn text(
        &mut self,
        fonts: &mut FontSet,
        kind: FontKind,
        size: f64,
        x: f64,
        y: f64,
        text: &str,
    ) -> &mut Self {
        if text.is_empty() {
            return self;
        }
        let glyphs = fonts.get(kind).encode(text);
        let hex: String = glyphs.iter().map(|b| format!("{b:02X}")).collect();
        let s = format!(
            "BT /{} {} Tf {} {} Td <{}> Tj ET",
            FontSet::resource_name(kind),
            n(size),
            n(x),
            n(y),
            hex
        );
        self.op(&s)
    }

    /// Paints image XObject `name` into the rectangle.
    pub fn image(&mut self, name: &str, x: f64, y: f64, w: f64, h: f64) -> &mut Self {
        let s = format!(
            "q {} 0 0 {} {} {} cm /{} Do Q",
            n(w),
            n(h),
            n(x),
            n(y),
            name
        );
        self.op(&s)
    }

    pub fn into_bytes(self) -> Vec<u8> {
        self.ops.into_bytes()
    }
}

pub fn deflate(data: &[u8]) -> Vec<u8> {
    let mut enc = ZlibEncoder::new(Vec::new(), Compression::default());
    let _ = enc.write_all(data);
    enc.finish().unwrap_or_default()
}

/// Adds a Flate-compressed content stream.
pub fn add_content_stream(doc: &mut Document, content: Vec<u8>) -> ObjectId {
    let compressed = deflate(&content);
    doc.add_object(Stream::new(
        dictionary! { "Filter" => "FlateDecode" },
        compressed,
    ))
}

/// Adds a PNG as an image XObject (RGB + alpha as SMask). Returns (id, width, height).
pub fn add_png(doc: &mut Document, png: &[u8]) -> anyhow::Result<(ObjectId, u32, u32)> {
    let image = image::load_from_memory_with_format(png, image::ImageFormat::Png)
        .context("cannot decode PNG")?
        .to_rgba8();
    let (w, h) = image.dimensions();
    let mut rgb = Vec::with_capacity((w * h * 3) as usize);
    let mut alpha = Vec::with_capacity((w * h) as usize);
    for px in image.pixels() {
        rgb.extend_from_slice(&px.0[..3]);
        alpha.push(px.0[3]);
    }
    let opaque = alpha.iter().all(|a| *a == 255);

    let mut dict = dictionary! {
        "Type" => "XObject",
        "Subtype" => "Image",
        "Width" => w as i64,
        "Height" => h as i64,
        "ColorSpace" => "DeviceRGB",
        "BitsPerComponent" => 8,
        "Filter" => "FlateDecode",
    };
    if !opaque {
        let smask = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => w as i64,
                "Height" => h as i64,
                "ColorSpace" => "DeviceGray",
                "BitsPerComponent" => 8,
                "Filter" => "FlateDecode",
            },
            deflate(&alpha),
        ));
        dict.set("SMask", Object::Reference(smask));
    }
    let id = doc.add_object(Stream::new(dict, deflate(&rgb)));
    Ok((id, w, h))
}
