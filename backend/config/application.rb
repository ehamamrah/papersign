require_relative "boot"

require "rails"
require "active_model/railtie"
require "active_job/railtie"
require "active_record/railtie"
require "active_storage/engine"
require "action_controller/railtie"
require "action_mailer/railtie"
require "action_view/railtie"

Bundler.require(*Rails.groups)

module Papersign
  class Application < Rails::Application
    config.load_defaults 8.1

    config.autoload_lib(ignore: %w[assets tasks])

    config.api_only = true
    config.time_zone = "UTC"

    # Background jobs run on Solid Queue, stored in the primary database.
    config.active_job.queue_adapter = :solid_queue

    # Single-node deployment: an in-process cache is enough (used for rate limiting).
    config.cache_store = :memory_store, { size: 32.megabytes }

    # Active Storage: we only store and stream PDFs/PNGs, no variants or analysis.
    config.active_storage.variant_processor = :disabled
    config.active_storage.analyzers = []
    config.active_storage.previewers = []
    config.active_storage.draw_routes = false

    # Public URL of the app (used for signing links in emails).
    config.x.app_url = ENV.fetch("APP_URL", "http://localhost:5173").chomp("/")
    config.x.mail_from = ENV.fetch("MAIL_FROM", "PaperSign <no-reply@localhost>")

    # Errors raised outside controllers (e.g. malformed multipart bodies) still use the
    # contract's error envelope.
    config.exceptions_app = lambda do |env|
      status = env["PATH_INFO"].to_s.delete_prefix("/").to_i
      status = 500 unless status.between?(400, 599)
      code = { 400 => "validation_failed", 401 => "unauthorized", 403 => "forbidden", 404 => "not_found",
               409 => "invalid_state", 422 => "validation_failed", 429 => "rate_limited" }.fetch(status, "server_error")
      message = status == 500 ? "Something went wrong. Please try again." : Rack::Utils::HTTP_STATUS_CODES.fetch(status, "Error")
      body = { error: { code: code, message: message } }.to_json
      [ status, { "content-type" => "application/json; charset=utf-8" }, [ body ] ]
    end

    # Upload limits
    config.x.max_upload_bytes = 20.megabytes
  end
end
