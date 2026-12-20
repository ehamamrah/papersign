module Signing
  # A recipient refuses to sign: the whole document is declined and the owner is told.
  class Decline
    def initialize(recipient:, reason:, request:)
      @recipient = recipient
      @document = recipient.document
      @reason = reason.to_s.strip.presence
      @request = request
    end

    def call
      if @reason && @reason.length > 500
        raise ApiError.validation({ "reason" => [ "is too long (maximum is 500 characters)" ] })
      end

      @document.with_lock do
        @recipient.reload
        status = Status.new(@recipient)
        raise ApiError.invalid_state("This document can no longer be declined") unless status.can_sign?

        now = Time.current
        @recipient.update!(status: "declined", declined_at: now, decline_reason: @reason)
        @document.update!(status: "declined")
        AuditEvent.log!(document: @document, action: :recipient_declined, request: @request, actor: @recipient,
                        metadata: { reason: @reason }.compact)
        OwnerMailer.declined(@recipient).deliver_later
      end
      @recipient
    end
  end
end
