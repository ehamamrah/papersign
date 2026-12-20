module Api
  class RecipientsController < BaseController
    before_action :load_document

    def create
      recipient = nil
      @document.with_lock do
        ensure_draft!
        recipient = @document.recipients.new(recipient_params)
        recipient.signing_order ||= 1
        validation_error!(recipient) unless recipient.save
        @document.touch
      end
      render_data(Serializer.recipient(recipient), status: :created)
    end

    def update
      recipient = nil
      @document.with_lock do
        ensure_draft!
        recipient = @document.recipients.find(params[:recipient_id])
        recipient.assign_attributes(recipient_params)
        validation_error!(recipient) unless recipient.save
        @document.touch
      end
      render_data(Serializer.recipient(recipient))
    end

    def destroy
      @document.with_lock do
        ensure_draft!
        @document.recipients.find(params[:recipient_id]).destroy!
        @document.touch
      end
      head :no_content
    end

    def remind
      recipient = @document.recipients.find(params[:recipient_id])
      @document.with_lock do
        raise ApiError.invalid_state("Reminders can only be sent for documents out for signature") unless @document.sent?
        recipient.reload
        unless recipient.awaiting_signature?
          raise ApiError.invalid_state("This recipient is not waiting to sign")
        end

        SigningRequestMailer.reminder(recipient).deliver_later
        AuditEvent.log!(document: @document, action: :reminder_sent, request: request, actor: current_user,
                        recipient: recipient,
                        metadata: { recipient_name: recipient.name, recipient_email: recipient.email })
      end
      render_data(Serializer.recipient(recipient))
    end

    private

    def load_document
      @document = find_document(params[:document_id])
    end

    def ensure_draft!
      raise ApiError.invalid_state("Recipients can only be changed while the document is a draft") unless @document.draft?
    end

    def recipient_params
      attrs = params.permit(:name, :email, :signing_order).to_h
      if attrs.key?("signing_order")
        order = attrs["signing_order"]
        unless order.nil? || order.is_a?(Integer) || order.to_s.match?(/\A\d+\z/)
          raise ApiError.validation({ "signing_order" => [ "must be an integer" ] })
        end
        attrs["signing_order"] = order.nil? ? 1 : order.to_i
      end
      attrs
    end
  end
end
