module Documents
  # Marks the next group of recipients as "sent" and emails them their signing link.
  # With sequential signing that is the lowest signing_order that still has unsigned
  # recipients; otherwise it is everyone still pending.
  class NotifyRecipients
    def initialize(document:, actor: nil, request: nil)
      @document = document
      @actor = actor
      @request = request
    end

    def call
      group = eligible_recipients
      now = Time.current

      group.each do |recipient|
        recipient.update!(status: "sent", sent_at: now)
        SigningRequestMailer.request_signature(recipient).deliver_later
        AuditEvent.log!(document: @document, action: :email_sent, request: @request, actor: @actor,
                        recipient: recipient,
                        metadata: { kind: "signing_request", recipient_name: recipient.name,
                                    recipient_email: recipient.email })
      end

      group
    end

    private

    def eligible_recipients
      recipients = @document.recipients.reload.to_a
      pending = recipients.select(&:pending?)
      return pending unless @document.sequential_signing?

      current_order = recipients.reject(&:signed?).map(&:signing_order).min
      return [] unless current_order

      pending.select { |r| r.signing_order == current_order }
    end
  end
end
