module Signing
  # Works out whether a recipient may sign right now, and if not, why.
  class Status
    attr_reader :reason

    def initialize(recipient)
      @recipient = recipient
      @document = recipient.document
      @reason = compute_reason
    end

    def can_sign?
      reason.nil?
    end

    private

    def compute_reason
      return "voided" if @document.voided?
      return "document_completed" if @document.completed?
      return "already_signed" if @recipient.signed?
      return "declined" if @recipient.declined? || @document.declined?
      return "not_your_turn" if @recipient.pending?

      nil
    end
  end
end
