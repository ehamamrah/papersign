module Api
  # Public signing endpoints. The unguessable recipient token in the URL is the credential.
  class SigningController < ApplicationController
    rate_limit to: 120, within: 1.minute, with: -> { render_rate_limited }
    rate_limit to: 15, within: 1.minute, only: %i[complete decline], name: "sign-write",
               with: -> { render_rate_limited }

    before_action :load_recipient

    def show
      status = Signing::Status.new(@recipient)
      if status.can_sign? && @recipient.sent?
        @document.with_lock do
          @recipient.reload
          if @recipient.sent?
            @recipient.update!(status: "viewed", viewed_at: Time.current)
            AuditEvent.log!(document: @document, action: :recipient_viewed, request: request, actor: @recipient)
          end
        end
      end
      render_session
    end

    def file
      raise ApiError.not_found if @document.voided?

      send_pdf(@document.original_file, @document.file_name, "inline")
    end

    def signed_file
      raise ApiError.not_found("The signed PDF is not available yet") unless @document.completed? && @document.has_signed_file?

      send_pdf(@document.signed_file, @document.signed_file_name, "attachment")
    end

    def complete
      Signing::Complete.new(recipient: @recipient, params: params, request: request).call
      reload_recipient
      render_session
    end

    def decline
      Signing::Decline.new(recipient: @recipient, reason: params[:reason], request: request).call
      reload_recipient
      render_session
    end

    private

    def load_recipient
      @recipient = Recipient.find_by_token(params[:token])
      # Links are never handed out for drafts, so treat them as unknown.
      raise ApiError.not_found("This signing link is not valid") if @recipient.nil? || @recipient.document.draft?

      @document = @recipient.document
    end

    def reload_recipient
      @recipient = Recipient.includes(document: :owner).find(@recipient.id)
      @document = @recipient.document
    end

    def render_session
      status = Signing::Status.new(@recipient)
      render_data(Serializer.signing_session(@recipient, can_sign: status.can_sign?, reason: status.reason))
    end

    def send_pdf(attachment, filename, disposition)
      raise ApiError.not_found unless attachment.attached?

      response.headers["Cache-Control"] = "private, no-store"
      response.headers["X-Content-Type-Options"] = "nosniff"
      response.headers["Referrer-Policy"] = "no-referrer"
      send_data attachment.download, type: "application/pdf", filename: filename, disposition: disposition
    end
  end
end
