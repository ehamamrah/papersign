//! Renders the HTML + text templates (minijinja) and picks the sender address.

use anyhow::Context;
use minijinja::Environment;

use crate::platform::mail::Mailbox;

pub struct Composer {
    from: Mailbox,
    /// Public URL without a trailing slash.
    pub app_url: String,
    templates: Environment<'static>,
}

impl Composer {
    pub fn new(mail_from: &str, app_url: &str) -> anyhow::Result<Self> {
        Ok(Self {
            from: mail_from
                .parse()
                .with_context(|| format!("MAIL_FROM is not a valid address: {mail_from:?}"))?,
            app_url: app_url.to_string(),
            templates: templates()?,
        })
    }

    /// `"Jane Doe via PaperSign" <no-reply@example.com>` so recipients see who is asking.
    pub fn on_behalf_of(&self, name: &str) -> Mailbox {
        Mailbox::new(
            Some(format!("{name} via PaperSign")),
            self.from.email.clone(),
        )
    }

    pub fn default_from(&self) -> Mailbox {
        self.from.clone()
    }

    /// Renders `<name>.html` and `<name>.txt` with the shared context.
    pub fn render(&self, name: &str, ctx: minijinja::Value) -> anyhow::Result<(String, String)> {
        let app_host = self
            .app_url
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .to_string();
        let ctx = minijinja::context! { app_url => &self.app_url, app_host => app_host, ..ctx };
        let html = self
            .templates
            .get_template(&format!("{name}.html"))?
            .render(&ctx)?;
        let text = self
            .templates
            .get_template(&format!("{name}.txt"))?
            .render(&ctx)?;
        Ok((html, text))
    }
}

fn templates() -> anyhow::Result<Environment<'static>> {
    let mut env = Environment::new();
    // HTML-escape only what matters (`& < > " '`), leaving URLs readable.
    env.set_formatter(|out, state, value| {
        if *state.auto_escape() == minijinja::AutoEscape::Html
            && !value.is_safe()
            && !value.is_none()
        {
            out.write_str(&escape_html(&value.to_string()))
                .map_err(minijinja::Error::from)
        } else {
            minijinja::escape_formatter(out, state, value)
        }
    });
    // Escaped text with line breaks as <br>.
    env.add_filter("nl2br", |text: String| {
        minijinja::Value::from_safe_string(escape_html(&text).replace('\n', "<br>"))
    });
    macro_rules! add {
        ($($name:literal),* $(,)?) => {
            $( env.add_template($name, include_str!(concat!("templates/", $name)))?; )*
        };
    }
    add!(
        "layout.html",
        "layout.txt",
        "signing_request.html",
        "signing_request.txt",
        "cancelled.html",
        "cancelled.txt",
        "declined.html",
        "declined.txt",
        "completed.html",
        "completed.txt",
        "welcome.html",
        "welcome.txt",
    );
    Ok(env)
}

fn escape_html(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            c => escaped.push(c),
        }
    }
    escaped
}
