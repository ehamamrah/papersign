module Signing
  # Validates and normalizes one submitted field value. Returns the value to store
  # (nil for an empty optional field) or raises ArgumentError with a user-facing message.
  class FieldValue
    MAX_TEXT = 1000
    MAX_IMAGE_BYTES = 2.megabytes
    PNG_SIGNATURE = "\x89PNG\r\n\x1A\n".b
    DATA_URL = %r{\Adata:image/png;base64,(?<data>[A-Za-z0-9+/=\s]+)\z}

    def self.normalize(field, raw)
      new(field, raw).normalize
    end

    def initialize(field, raw)
      @field = field
      @raw = raw.nil? ? nil : raw.to_s
    end

    def normalize
      return nil if blank?

      case @field.field_type
      when "signature", "initials" then png!
      when "date" then date!
      when "checkbox" then checkbox!
      else text!
      end
    end

    def blank?
      @raw.nil? || @raw.strip.empty?
    end

    private

    def png!
      match = DATA_URL.match(@raw.strip)
      raise ArgumentError, "must be a PNG data URL" unless match

      bytes = Base64.decode64(match[:data].gsub(/\s/, ""))
      raise ArgumentError, "image is too large" if bytes.bytesize > MAX_IMAGE_BYTES
      raise ArgumentError, "must be a PNG image" unless bytes.start_with?(PNG_SIGNATURE)

      # Make sure the stamper will be able to embed it later.
      png = Prawn::Images::PNG.new(bytes)
      raise ArgumentError, "image is empty" if png.width.to_i.zero? || png.height.to_i.zero?

      "data:image/png;base64,#{Base64.strict_encode64(bytes)}"
    rescue Prawn::Errors::UnsupportedImageType, Zlib::Error, StandardError => e
      raise e if e.is_a?(ArgumentError)

      raise ArgumentError, "must be a valid PNG image"
    end

    def date!
      value = @raw.strip
      raise ArgumentError, "must be a date formatted YYYY-MM-DD" unless value.match?(/\A\d{4}-\d{2}-\d{2}\z/)

      Date.iso8601(value)
      value
    rescue Date::Error
      raise ArgumentError, "must be a valid date"
    end

    def checkbox!
      value = @raw.strip.downcase
      raise ArgumentError, "must be \"true\" or \"false\"" unless %w[true false].include?(value)

      value
    end

    def text!
      value = @raw.strip
      raise ArgumentError, "is too long (maximum is #{MAX_TEXT} characters)" if value.length > MAX_TEXT

      value
    end
  end
end
