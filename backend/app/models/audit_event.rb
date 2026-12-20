class AuditEvent < ApplicationRecord
  ACTIONS = %w[
    document_created document_sent document_voided document_completed
    email_sent reminder_sent recipient_viewed recipient_signed
    recipient_declined signed_file_generated
  ].freeze

  belongs_to :document, inverse_of: :audit_events
  belongs_to :recipient, optional: true
  belongs_to :user, optional: true

  validates :action, inclusion: { in: ACTIONS }

  # actor: a User (owner/admin), a Recipient (signer) or nil (system).
  # Name/email are snapshotted so the trail survives user deletion.
  def self.log!(document:, action:, request: nil, actor: nil, recipient: nil, metadata: {})
    recipient ||= actor if actor.is_a?(Recipient)
    create!(
      document: document,
      action: action.to_s,
      user: actor.is_a?(User) ? actor : nil,
      recipient: recipient,
      actor_name: actor&.name,
      actor_email: actor&.email,
      ip_address: request&.remote_ip,
      user_agent: request&.user_agent.to_s.truncate(255).presence,
      metadata: metadata
    )
  end
end
