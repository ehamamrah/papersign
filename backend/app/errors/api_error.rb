# Raised anywhere in a request to produce the contract's error envelope.
class ApiError < StandardError
  attr_reader :status, :code, :details

  def initialize(status:, code:, message:, details: nil)
    super(message)
    @status = status
    @code = code
    @details = details
  end

  def self.invalid_state(message)
    new(status: :conflict, code: "invalid_state", message: message)
  end

  def self.validation(details, message: "Validation failed")
    new(status: :unprocessable_entity, code: "validation_failed", message: message, details: details)
  end

  def self.not_ready(details, message: "The document is not ready to be sent")
    new(status: :unprocessable_entity, code: "not_ready", message: message, details: details)
  end

  def self.forbidden(message = "You are not allowed to do that")
    new(status: :forbidden, code: "forbidden", message: message)
  end

  def self.not_found(message = "Not found")
    new(status: :not_found, code: "not_found", message: message)
  end

  def self.unauthorized(message = "Authentication required")
    new(status: :unauthorized, code: "unauthorized", message: message)
  end
end
