module Documents
  # draft → sent: validates readiness and emails the first recipients.
  class Send
    def initialize(document:, actor:, request:)
      @document = document
      @actor = actor
      @request = request
    end

    def call
      @document.with_lock do
        raise ApiError.invalid_state("Only draft documents can be sent") unless @document.draft?

        details = readiness_problems
        raise ApiError.not_ready(details) if details.any?

        @document.update!(status: "sent", sent_at: Time.current)
        AuditEvent.log!(document: @document, action: :document_sent, request: @request, actor: @actor,
                        metadata: { recipient_count: @document.recipients.size,
                                    sequential_signing: @document.sequential_signing })
        NotifyRecipients.new(document: @document, actor: @actor, request: @request).call
      end
      @document
    end

    private

    def readiness_problems
      recipients = @document.recipients.reload.to_a
      fields = @document.fields.reload.to_a
      details = {}

      details["recipients"] = [ "add at least one recipient" ] if recipients.empty?

      without_fields = recipients.reject { |r| fields.any? { |f| f.recipient_id == r.id } }
      if without_fields.any?
        details["fields"] = without_fields.map { |r| "#{r.name} (#{r.email}) has no fields to fill in" }
      end

      recipient_ids = recipients.map(&:id).to_set
      orphans = fields.reject { |f| recipient_ids.include?(f.recipient_id) }
      (details["fields"] ||= []) << "#{orphans.size} field(s) are not assigned to a recipient" if orphans.any?

      out_of_range = fields.select { |f| f.page > @document.page_count }
      (details["fields"] ||= []) << "#{out_of_range.size} field(s) are on pages that don't exist" if out_of_range.any?

      details
    end
  end
end
