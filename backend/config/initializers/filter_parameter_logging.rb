# Keep secrets and bulky signature data out of the logs.
Rails.application.config.filter_parameters += [
  :passw, :secret, :token, :_key, :crypt, :salt, :certificate, :otp, :value, :authorization
]

# Signing tokens travel in the URL path (/api/sign/:token). Redact them from the
# "Started GET ..." request log line as well.
module RedactSigningTokenInRequestLog
  private

  def started_request_message(request)
    super.sub(%r{/sign/[^/\s"?]+}, "/sign/[FILTERED]")
  end
end
Rails::Rack::Logger.prepend(RedactSigningTokenInRequestLog)
