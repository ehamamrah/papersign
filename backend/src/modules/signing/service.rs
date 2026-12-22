use sqlx::{PgPool, Postgres, Transaction};

use super::{session::SigningSession, submission};
use crate::modules::documents::{
    Document, Recipient, SigningBlock, SigningDesk, Turn, TurnLock, parse_reason,
};
use crate::platform::{
    error::{AppError, AppResult},
    http::client::ClientInfo,
    jobs::WorkerSignal,
    validation::JsonMap,
};

/// Public signing. The unguessable recipient token in the URL is the credential.
#[derive(Clone)]
pub struct Signing {
    db: PgPool,
    desk: SigningDesk,
    worker: WorkerSignal,
}

fn invalid_link() -> AppError {
    AppError::NotFound("This signing link is not valid".into())
}

fn blocked(block: SigningBlock) -> AppError {
    AppError::invalid_state(match block {
        SigningBlock::Voided => "This document has been voided by the sender",
        SigningBlock::DocumentCompleted => "This document has already been completed",
        SigningBlock::AlreadySigned => "You have already signed this document",
        SigningBlock::Declined => "This document has been declined",
        SigningBlock::NotYourTurn => "It is not your turn to sign yet",
    })
}

impl Signing {
    pub fn new(db: PgPool, desk: SigningDesk, worker: WorkerSignal) -> Self {
        Self { db, desk, worker }
    }

    pub async fn find(&self, token: &str) -> AppResult<(Recipient, Document)> {
        self.desk
            .find_by_token(token)
            .await?
            .ok_or_else(invalid_link)
    }

    /// Opens the signing page; the first time counts as viewing the document.
    pub async fn open(&self, token: &str, client: &ClientInfo) -> AppResult<SigningSession> {
        let (recipient, document) = self.find(token).await?;
        let recipient = self.desk.record_view(recipient, &document, client).await?;
        self.session(recipient, document).await
    }

    /// Signs with the submitted values.
    pub async fn complete(
        &self,
        token: &str,
        client: &ClientInfo,
        body: JsonMap,
    ) -> AppResult<SigningSession> {
        let (recipient, document) = self.find(token).await?;
        if let Some(block) = recipient.signing_block(&document) {
            return Err(blocked(block));
        }
        // Fields are frozen once a document is sent, so validate before locking.
        let own_fields = self.desk.fields(&recipient).await?;
        let values = tokio::task::spawn_blocking(move || submission::validate(&body, &own_fields))
            .await
            .map_err(anyhow::Error::from)?
            .map_err(|details| {
                AppError::validation_msg("Please complete all required fields", details)
            })?;

        let (mut tx, turn) = self.begin(&recipient).await?;
        let turn = turn.map_err(blocked)?;
        self.desk
            .record_signature(&mut tx, turn, &values, client)
            .await?;
        self.commit(tx).await?;
        self.reload(token).await
    }

    /// The recipient refuses to sign.
    pub async fn decline(
        &self,
        token: &str,
        client: &ClientInfo,
        body: &JsonMap,
    ) -> AppResult<SigningSession> {
        let (recipient, _) = self.find(token).await?;
        let (mut tx, turn) = self.begin(&recipient).await?;
        let turn =
            turn.map_err(|_| AppError::invalid_state("This document can no longer be declined"))?;
        let reason = parse_reason(body)?;
        self.desk
            .record_refusal(&mut tx, turn, reason.as_deref(), client)
            .await?;
        self.commit(tx).await?;
        self.reload(token).await
    }

    /// Opens a transaction holding the document lock, with the recipient's turn or
    /// the reason they don't have one.
    async fn begin(
        &self,
        recipient: &Recipient,
    ) -> AppResult<(Transaction<'static, Postgres>, Result<Turn, SigningBlock>)> {
        let mut tx = self.db.begin().await?;
        let turn = match self.desk.lock_turn(&mut tx, recipient).await? {
            TurnLock::Open(turn) => Ok(*turn),
            TurnLock::Blocked(block) => Err(block),
            TurnLock::Gone => return Err(invalid_link()),
        };
        Ok((tx, turn))
    }

    async fn commit(&self, tx: Transaction<'static, Postgres>) -> AppResult<()> {
        tx.commit().await?;
        self.worker.wake();
        Ok(())
    }

    async fn reload(&self, token: &str) -> AppResult<SigningSession> {
        let (recipient, document) = self.find(token).await?;
        self.session(recipient, document).await
    }

    async fn session(&self, recipient: Recipient, document: Document) -> AppResult<SigningSession> {
        let sender_name = self.desk.sender_name(&document).await?;
        let fields = self.desk.fields(&recipient).await?;
        Ok(SigningSession::new(
            recipient,
            document,
            sender_name,
            &fields,
        ))
    }
}
