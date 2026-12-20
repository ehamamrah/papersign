module Documents
  # sent → voided: signing links stop working and recipients are told.
  class Void
    def initialize(document:, actor:, request:, reason: nil)
      @document = document
      @actor = actor
      @request = request
      @reason = reason.to_s.strip.presence
    end

    def call
      if @reason && @reason.length > 500
        raise ApiError.validation({ "reason" => [ "is too long (maximum is 500 characters)" ] })
      end

      @document.with_lock do
        raise ApiError.invalid_state("Only documents out for signature can be voided") unless @document.sent?

        @document.update!(status: "voided", voided_at: Time.current, void_reason: @reason)
        AuditEvent.log!(document: @document, action: :document_voided, request: @request, actor: @actor,
                        metadata: { reason: @reason }.compact)

        # Everyone who already received a link learns that it no longer works.
        @document.recipients.reload.reject(&:pending?).each do |recipient|
          SigningRequestMailer.with(
            recipient_name: recipient.name, recipient_email: recipient.email, title: @document.title,
            sender_name: @document.owner.name, sender_email: @document.owner.email, reason: @reason
          ).cancelled.deliver_later
        end
      end
      @document
    end
  end
end
