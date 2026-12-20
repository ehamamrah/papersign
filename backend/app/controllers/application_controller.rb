class ApplicationController < ActionController::API
  wrap_parameters false

  rescue_from StandardError, with: :render_server_error
  rescue_from ActiveRecord::RecordNotFound, with: :render_not_found
  rescue_from ActiveRecord::RecordInvalid, with: :render_record_invalid
  rescue_from ActionController::ParameterMissing, with: :render_parameter_missing
  rescue_from ActionDispatch::Http::Parameters::ParseError, with: :render_parse_error
  rescue_from ApiError, with: :render_api_error

  # Catch-all for unknown /api routes.
  def route_not_found
    render_error(:not_found, "not_found", "Not found")
  end

  private

  def render_data(data, status: :ok, meta: nil)
    body = { data: data }
    body[:meta] = meta if meta
    render json: body, status: status
  end

  def render_error(status, code, message, details = nil)
    error = { code: code, message: message }
    error[:details] = details if details.present?
    render json: { error: error }, status: status
  end

  def render_api_error(error)
    render_error(error.status, error.code, error.message, error.details)
  end

  def render_not_found(_error = nil)
    render_error(:not_found, "not_found", "Not found")
  end

  def render_record_invalid(error)
    render_error(:unprocessable_entity, "validation_failed", "Validation failed", error_details(error.record))
  end

  def render_parameter_missing(error)
    render_error(:unprocessable_entity, "validation_failed", "Validation failed", { error.param.to_s => [ "is required" ] })
  end

  def render_parse_error(_error)
    render_error(:unprocessable_entity, "validation_failed", "Request body is not valid JSON", { body: [ "is not valid JSON" ] })
  end

  def render_rate_limited
    render_error(:too_many_requests, "rate_limited", "Too many requests. Please wait a moment and try again.")
  end

  def render_server_error(error)
    Rails.logger.error("#{error.class}: #{error.message}\n#{Array(error.backtrace).first(15).join("\n")}")
    render_error(:internal_server_error, "server_error", "Something went wrong. Please try again.")
  end

  def error_details(record)
    record.errors.group_by_attribute.transform_keys(&:to_s).transform_values { |errors| errors.map(&:message) }
  end

  def validation_error!(record)
    raise ApiError.validation(error_details(record))
  end
end
