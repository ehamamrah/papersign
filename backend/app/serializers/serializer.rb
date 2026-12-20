# Plain serializers producing exactly the shapes in contracts/openapi.yaml.
module Serializer
  module_function

  def time(value)
    value&.utc&.iso8601
  end

  def user(user)
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      created_at: time(user.created_at)
    }
  end

  def owner(user)
    { id: user.id, name: user.name, email: user.email }
  end

  # Signing links are only exposed to owners/admins (all callers of this method)
  # and only once the recipient is no longer pending.
  def recipient(recipient)
    {
      id: recipient.id,
      name: recipient.name,
      email: recipient.email,
      signing_order: recipient.signing_order,
      status: recipient.status,
      signing_url: recipient.pending? ? nil : recipient.signing_url,
      sent_at: time(recipient.sent_at),
      viewed_at: time(recipient.viewed_at),
      signed_at: time(recipient.signed_at),
      declined_at: time(recipient.declined_at),
      decline_reason: recipient.decline_reason
    }
  end

  def field(field, recipient_signed: nil)
    signed = recipient_signed.nil? ? field.recipient&.signed? : recipient_signed
    {
      id: field.id,
      recipient_id: field.recipient_id,
      field_type: field.field_type,
      page: field.page,
      x: field.x,
      y: field.y,
      width: field.width,
      height: field.height,
      required: field.required,
      label: field.label,
      value: signed ? field.value : nil
    }
  end

  def document_summary(document)
    {
      id: document.id,
      title: document.title,
      status: document.status,
      page_count: document.page_count,
      owner: owner(document.owner),
      recipients: document.recipients.map { |r| recipient(r) },
      created_at: time(document.created_at),
      updated_at: time(document.updated_at),
      sent_at: time(document.sent_at),
      completed_at: time(document.completed_at),
      has_signed_file: document.has_signed_file?
    }
  end

  def document(document)
    signed_ids = document.recipients.select(&:signed?).map(&:id).to_set
    document_summary(document).merge(
      message: document.message,
      sequential_signing: document.sequential_signing,
      fields: document.fields.map { |f| field(f, recipient_signed: signed_ids.include?(f.recipient_id)) },
      file_name: document.file_name,
      file_size: document.file_size,
      signed_file_sha256: document.signed_file_sha256
    )
  end

  def signing_session(recipient, can_sign:, reason:)
    document = recipient.document
    signed = recipient.signed?
    {
      document: {
        title: document.title,
        message: document.message,
        page_count: document.page_count,
        owner_name: document.owner.name,
        status: document.status,
        has_signed_file: document.has_signed_file?
      },
      recipient: {
        name: recipient.name,
        email: recipient.email,
        status: recipient.status
      },
      fields: recipient.fields.order(:page, :y, :x, :id).map { |f| field(f, recipient_signed: signed) },
      can_sign: can_sign,
      reason: reason
    }
  end

  def audit_event(event)
    {
      id: event.id,
      action: event.action,
      actor_name: event.actor_name,
      actor_email: event.actor_email,
      ip_address: event.ip_address,
      user_agent: event.user_agent,
      metadata: event.metadata || {},
      created_at: time(event.created_at)
    }
  end
end
