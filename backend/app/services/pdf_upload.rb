# Validates an uploaded file is a real, readable PDF and extracts its page count.
class PdfUpload
  MAGIC = "%PDF-".b

  attr_reader :page_count

  def initialize(file)
    @file = file
  end

  def validate!
    raise invalid("is required") unless @file.respond_to?(:read) && @file.respond_to?(:size)
    raise invalid("must not be empty") if @file.size.zero?
    raise invalid("must be at most 20 MB") if @file.size > Rails.configuration.x.max_upload_bytes

    head = read_bytes(1024)
    raise invalid("must be a PDF file") unless head.include?(MAGIC)

    pdf = CombinePDF.parse(read_bytes, allow_optional_content: true)
    @page_count = pdf.pages.size
    raise invalid("has no pages") if @page_count.zero?

    self
  rescue ApiError
    raise
  rescue StandardError => e
    Rails.logger.info("[upload] rejected PDF: #{e.class}: #{e.message.to_s.truncate(200)}")
    raise invalid("could not be read as a PDF (it may be damaged or password protected)")
  end

  private

  def read_bytes(length = nil)
    @file.rewind
    data = @file.read(length)
    @file.rewind
    data.to_s.b
  end

  def invalid(message)
    ApiError.validation({ "file" => [ message ] })
  end
end
