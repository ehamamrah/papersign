module Api
  class DocumentsController < BaseController
    PER_PAGE_DEFAULT = 20
    PER_PAGE_MAX = 100

    def index
      scope = params[:scope].presence || "mine"
      unless %w[mine all].include?(scope)
        raise ApiError.validation({ "scope" => [ "must be mine or all" ] })
      end
      if params[:status].present? && !Document::STATUSES.include?(params[:status])
        raise ApiError.validation({ "status" => [ "is not a valid status" ] })
      end

      base = Document.visible_to(current_user, scope)
      counts = Document::STATUSES.index_with(0).merge(base.group(:status).count)

      filtered = base.search(params[:q])
      filtered = filtered.where(status: params[:status]) if params[:status].present?

      page = [ params[:page].to_i, 1 ].max
      per_page = params[:per_page].present? ? params[:per_page].to_i.clamp(1, PER_PAGE_MAX) : PER_PAGE_DEFAULT
      total = filtered.count

      documents = filtered.includes(:owner, :recipients, signed_file_attachment: :blob)
                          .order(created_at: :desc, id: :desc)
                          .offset((page - 1) * per_page)
                          .limit(per_page)

      render_data(
        documents.map { |d| Serializer.document_summary(d) },
        meta: { page: page, per_page: per_page, total: total, counts: counts }
      )
    end

    def create
      file = params.require(:file)
      upload = PdfUpload.new(file).validate!

      title = params[:title].to_s.strip.presence ||
              File.basename(file.original_filename.to_s, ".*").strip.presence ||
              "Untitled document"
      filename = ActiveStorage::Filename.new(file.original_filename.presence || "document.pdf").sanitized
      filename = "#{filename}.pdf" unless filename.downcase.end_with?(".pdf")

      document = current_user.documents.new(title: title.truncate(200, omission: ""), page_count: upload.page_count)
      Document.transaction do
        validation_error!(document) unless document.save
        file.rewind
        document.original_file.attach(io: file, filename: filename, content_type: "application/pdf", identify: false)
        AuditEvent.log!(document: document, action: :document_created, request: request, actor: current_user,
                        metadata: { file_name: filename, page_count: upload.page_count })
      end

      render_data(Serializer.document(load_document(document.id)), status: :created)
    end

    def show
      render_data(Serializer.document(load_document(params[:id])))
    end

    def update
      document = find_document
      document.with_lock do
        raise ApiError.invalid_state("Only draft documents can be edited") unless document.draft?

        attrs = params.permit(:title, :message, :sequential_signing).to_h
        attrs["sequential_signing"] = boolean(attrs["sequential_signing"]) if attrs.key?("sequential_signing")
        document.assign_attributes(attrs)
        validation_error!(document) unless document.save
      end
      render_data(Serializer.document(load_document(document.id)))
    end

    def destroy
      document = find_document
      document.with_lock do
        unless document.deletable?
          raise ApiError.invalid_state("Only draft, declined or voided documents can be deleted")
        end
        document.destroy!
      end
      head :no_content
    end

    def file
      document = find_document
      send_pdf(document.original_file, document.file_name, disposition: "inline")
    end

    def signed_file
      document = find_document
      raise ApiError.not_found("The signed PDF is not available yet") unless document.has_signed_file?

      send_pdf(document.signed_file, document.signed_file_name, disposition: "attachment")
    end

    # POST /documents/:id/send (named "deliver" because #send is a core Ruby method)
    def deliver
      document = find_document
      Documents::Send.new(document: document, actor: current_user, request: request).call
      render_data(Serializer.document(load_document(document.id)))
    end

    def void
      document = find_document
      Documents::Void.new(document: document, actor: current_user, request: request, reason: params[:reason]).call
      render_data(Serializer.document(load_document(document.id)))
    end

    def audit_events
      document = find_document
      render_data(document.audit_events.map { |e| Serializer.audit_event(e) })
    end

    private

    def load_document(id)
      visible_documents.includes(:owner, { recipients: [] }, { fields: [] },
                                 original_file_attachment: :blob, signed_file_attachment: :blob).find(id)
    end

    def send_pdf(attachment, filename, disposition:)
      raise ApiError.not_found unless attachment.attached?

      response.headers["Cache-Control"] = "private, no-store"
      response.headers["X-Content-Type-Options"] = "nosniff"
      send_data attachment.download, type: "application/pdf", filename: filename, disposition: disposition
    end
  end
end
