# Builds the final signed PDF (stamped pages + audit certificate) once every
# recipient has signed, stores it with its SHA-256 and emails everyone.
class FinalizeDocumentJob < ApplicationJob
  queue_as :default

  retry_on StandardError, wait: :polynomially_longer, attempts: 5
  discard_on ActiveJob::DeserializationError

  def perform(document)
    return unless document.completed?
    return if document.has_signed_file?

    original = document.original_file.download
    stamped_bytes = Pdf::Stamper.new(document).call.to_pdf

    certificate = Pdf::Certificate.new(
      document,
      original_sha256: Digest::SHA256.hexdigest(original),
      stamped_sha256: Digest::SHA256.hexdigest(stamped_bytes)
    ).render

    final = CombinePDF.parse(stamped_bytes, allow_optional_content: true)
    final << CombinePDF.parse(certificate)
    final.info[:Title] = document.title
    final.info[:Producer] = "PaperSign"
    final_bytes = final.to_pdf
    sha256 = Digest::SHA256.hexdigest(final_bytes)

    document.with_lock do
      return if document.has_signed_file?

      document.signed_file.attach(io: StringIO.new(final_bytes), filename: document.signed_file_name,
                                  content_type: "application/pdf", identify: false)
      document.update!(signed_file_sha256: sha256)
      AuditEvent.log!(document: document, action: :signed_file_generated,
                      metadata: { sha256: sha256, byte_size: final_bytes.bytesize })
    end

    CompletedMailer.completed(document).deliver_later
    document.recipients.select(&:signed?).each do |recipient|
      CompletedMailer.completed(document, recipient).deliver_later
    end
  end
end
