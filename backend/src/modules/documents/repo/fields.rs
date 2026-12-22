use sqlx::{PgConnection, PgExecutor};

use crate::modules::documents::domain::Field;

const COLUMNS: &str =
    "id, recipient_id, field_type, page, x, y, width, height, required, label, value";

pub async fn of_document(db: impl PgExecutor<'_>, document_id: i64) -> sqlx::Result<Vec<Field>> {
    sqlx::query_as::<_, Field>(sql!(
        "SELECT {COLUMNS} FROM fields WHERE document_id = $1 ORDER BY page, y, x, id"
    ))
    .bind(document_id)
    .fetch_all(db)
    .await
}

pub async fn of_recipient(db: impl PgExecutor<'_>, recipient_id: i64) -> sqlx::Result<Vec<Field>> {
    sqlx::query_as::<_, Field>(sql!(
        "SELECT {COLUMNS} FROM fields WHERE recipient_id = $1 ORDER BY page, y, x, id"
    ))
    .bind(recipient_id)
    .fetch_all(db)
    .await
}

/// Stores what a recipient filled in, all values in one statement rather than
/// one UPDATE per field.
pub async fn set_values(
    db: impl PgExecutor<'_>,
    recipient_id: i64,
    values: &[(i64, Option<String>)],
) -> sqlx::Result<()> {
    let (ids, values): (Vec<i64>, Vec<Option<&str>>) =
        values.iter().map(|(id, v)| (*id, v.as_deref())).unzip();
    sqlx::query(
        "UPDATE fields f SET value = u.value, updated_at = now()
         FROM UNNEST($1::int8[], $2::text[]) AS u(id, value)
         WHERE f.id = u.id AND f.recipient_id = $3",
    )
    .bind(&ids)
    .bind(&values)
    .bind(recipient_id)
    .execute(db)
    .await
    .map(|_| ())
}

pub struct NewField {
    /// `None` for a field to insert, otherwise the existing field to overwrite.
    pub id: Option<i64>,
    pub recipient_id: i64,
    pub field_type: String,
    pub page: i32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub required: bool,
    pub label: Option<String>,
}

/// Column-wise copy of a batch of fields, bound as arrays for `UNNEST`.
struct Columns<'a> {
    recipient_id: Vec<i64>,
    field_type: Vec<&'a str>,
    page: Vec<i32>,
    x: Vec<f64>,
    y: Vec<f64>,
    width: Vec<f64>,
    height: Vec<f64>,
    required: Vec<bool>,
    label: Vec<Option<&'a str>>,
}

impl<'a> Columns<'a> {
    fn of(fields: &[&'a NewField]) -> Self {
        Self {
            recipient_id: fields.iter().map(|f| f.recipient_id).collect(),
            field_type: fields.iter().map(|f| f.field_type.as_str()).collect(),
            page: fields.iter().map(|f| f.page).collect(),
            x: fields.iter().map(|f| f.x).collect(),
            y: fields.iter().map(|f| f.y).collect(),
            width: fields.iter().map(|f| f.width).collect(),
            height: fields.iter().map(|f| f.height).collect(),
            required: fields.iter().map(|f| f.required).collect(),
            label: fields.iter().map(|f| f.label.as_deref()).collect(),
        }
    }
}

/// Makes `fields` the document's whole field set: fields that aren't listed are
/// deleted, the others updated or inserted. Two set-based statements (UNNEST)
/// instead of one round trip per field.
pub async fn replace(
    conn: &mut PgConnection,
    document_id: i64,
    fields: &[NewField],
) -> sqlx::Result<()> {
    let kept: Vec<i64> = fields.iter().filter_map(|f| f.id).collect();
    sqlx::query("DELETE FROM fields WHERE document_id = $1 AND NOT (id = ANY($2))")
        .bind(document_id)
        .bind(&kept)
        .execute(&mut *conn)
        .await?;
    let (updates, inserts): (Vec<&NewField>, Vec<&NewField>) =
        fields.iter().partition(|f| f.id.is_some());
    if !updates.is_empty() {
        update_many(conn, document_id, &kept, &Columns::of(&updates)).await?;
    }
    if !inserts.is_empty() {
        insert_many(conn, document_id, &Columns::of(&inserts)).await?;
    }
    Ok(())
}

/// `ids` are in the same order as the columns.
async fn update_many(
    conn: &mut PgConnection,
    document_id: i64,
    ids: &[i64],
    cols: &Columns<'_>,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE fields f SET recipient_id = u.recipient_id, field_type = u.field_type,
             page = u.page, x = u.x, y = u.y, width = u.width, height = u.height,
             required = u.required, label = u.label, updated_at = now()
         FROM UNNEST($2::int8[], $3::int8[], $4::text[], $5::int4[], $6::float8[],
                     $7::float8[], $8::float8[], $9::float8[], $10::bool[], $11::text[])
              AS u(id, recipient_id, field_type, page, x, y, width, height, required, label)
         WHERE f.id = u.id AND f.document_id = $1",
    )
    .bind(document_id)
    .bind(ids)
    .bind(&cols.recipient_id)
    .bind(&cols.field_type)
    .bind(&cols.page)
    .bind(&cols.x)
    .bind(&cols.y)
    .bind(&cols.width)
    .bind(&cols.height)
    .bind(&cols.required)
    .bind(&cols.label)
    .execute(conn)
    .await
    .map(|_| ())
}

async fn insert_many(
    conn: &mut PgConnection,
    document_id: i64,
    cols: &Columns<'_>,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO fields (document_id, recipient_id, field_type, page, x, y, width,
             height, required, label)
         SELECT $1, * FROM UNNEST($2::int8[], $3::text[], $4::int4[], $5::float8[],
             $6::float8[], $7::float8[], $8::float8[], $9::bool[], $10::text[])",
    )
    .bind(document_id)
    .bind(&cols.recipient_id)
    .bind(&cols.field_type)
    .bind(&cols.page)
    .bind(&cols.x)
    .bind(&cols.y)
    .bind(&cols.width)
    .bind(&cols.height)
    .bind(&cols.required)
    .bind(&cols.label)
    .execute(conn)
    .await
    .map(|_| ())
}
