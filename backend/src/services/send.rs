//! Moving recipients from `pending` to `sent` and queueing their signing emails.

use sqlx::PgConnection;

use crate::{
    jobs::{Job, JobQueue},
    models::Document,
    services::documents,
};

/// Marks the next group of recipients `sent` and queues their emails: everyone
/// still pending, or with sequential signing only those with the lowest
/// `signing_order` that still has unsigned recipients. Returns how many were notified.
pub async fn notify_next_group(
    conn: &mut PgConnection,
    jobs: &JobQueue,
    document: &Document,
) -> anyhow::Result<usize> {
    let recipients = documents::recipients(conn, document.id).await?;
    let current_order = recipients
        .iter()
        .filter(|r| !r.is_signed())
        .map(|r| r.signing_order)
        .min();
    let group: Vec<_> = recipients
        .iter()
        .filter(|r| r.is_pending())
        .filter(|r| !document.sequential_signing || Some(r.signing_order) == current_order)
        .collect();

    for recipient in &group {
        sqlx::query(
            "UPDATE recipients SET status = 'sent', sent_at = now(), updated_at = now() WHERE id = $1",
        )
        .bind(recipient.id)
        .execute(&mut *conn)
        .await?;
        jobs.enqueue(
            conn,
            &Job::SigningRequest {
                recipient_id: recipient.id,
                reminder: false,
            },
        )
        .await?;
    }
    Ok(group.len())
}
