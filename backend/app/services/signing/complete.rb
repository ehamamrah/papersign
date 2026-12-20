module Signing
  # A recipient submits all of their field values at once.
  #
  # The document row is locked for the whole operation so that two signers
  # finishing at the same moment are serialized: exactly one of them sees
  # "everyone has signed" and completes the document.
  class Complete
    def initialize(recipient:, params:, request:)
      @recipient = recipient
      @document = recipient.document
      @params = params
      @request = request
    end

    def call
      completed = false

      @document.with_lock do
        @recipient.reload
        status = Status.new(@recipient)
        raise ApiError.invalid_state(message_for(status.reason)) unless status.can_sign?

        values = validate!
        now = Time.current

        @recipient.fields.each do |field|
          field.update!(value: values[field.id])
        end
        @recipient.update!(status: "signed", signed_at: now,
                           signed_ip: @request.remote_ip, signed_user_agent: @request.user_agent.to_s.truncate(255))
        AuditEvent.log!(document: @document, action: :recipient_signed, request: @request, actor: @recipient,
                        metadata: { fields_completed: values.compact.size })

        recipients = @document.recipients.reload.to_a
        if recipients.all?(&:signed?)
          @document.update!(status: "completed", completed_at: now)
          AuditEvent.log!(document: @document, action: :document_completed, request: @request, actor: @recipient)
          completed = true
        elsif @document.sequential_signing?
          # The next group is notified by the system, not on behalf of this signer.
          Documents::NotifyRecipients.new(document: @document, actor: nil, request: nil).call
        end
      end

      FinalizeDocumentJob.perform_later(@document) if completed
      @recipient
    end

    private

    def validate!
      errors = {}
      errors["consent"] = [ "must be accepted" ] unless @params[:consent] == true || @params[:consent].to_s == "true"

      submitted = @params[:fields]
      submitted = [] if submitted.nil?
      unless submitted.is_a?(Array)
        raise ApiError.validation({ "fields" => [ "must be an array" ] }, message: "Please complete all required fields")
      end

      own_fields = @recipient.fields.index_by(&:id)
      values = {}

      submitted.each_with_index do |entry, index|
        entry = entry.respond_to?(:to_unsafe_h) ? entry.to_unsafe_h : entry
        unless entry.is_a?(Hash)
          errors["fields[#{index}]"] = [ "must be an object with id and value" ]
          next
        end

        id = Integer(entry["id"].to_s, exception: false)
        field = id && own_fields[id]
        unless field
          errors[id ? "fields.#{id}" : "fields[#{index}].id"] = [ "is not one of your fields" ]
          next
        end

        begin
          values[field.id] = FieldValue.normalize(field, entry["value"])
        rescue ArgumentError => e
          errors["fields.#{field.id}"] = [ e.message ]
        end
      end

      own_fields.each_value do |field|
        next unless field.required
        next if values[field.id].present? || errors.key?("fields.#{field.id}")

        errors["fields.#{field.id}"] = [ "is required" ]
      end

      raise ApiError.validation(errors, message: "Please complete all required fields") if errors.any?

      values
    end

    def message_for(reason)
      {
        "voided" => "This document has been voided by the sender",
        "document_completed" => "This document has already been completed",
        "already_signed" => "You have already signed this document",
        "declined" => "This document has been declined",
        "not_your_turn" => "It is not your turn to sign yet"
      }.fetch(reason, "This document cannot be signed")
    end
  end
end
