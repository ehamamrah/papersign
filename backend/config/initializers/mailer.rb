# Action Mailer is configured entirely from the environment.
#
#   MAIL_FROM, SMTP_ADDRESS, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, SMTP_DOMAIN,
#   SMTP_AUTHENTICATION (plain|login|cram_md5), SMTP_ENABLE_STARTTLS (true|false)
#
# Without SMTP_ADDRESS, development writes emails to tmp/mails and production logs
# a warning (owners can still share signing links manually).
Rails.application.configure do
  app_uri = URI.parse(config.x.app_url)
  url_options = { host: app_uri.host, protocol: app_uri.scheme }
  url_options[:port] = app_uri.port unless [ 80, 443 ].include?(app_uri.port)
  config.action_mailer.default_url_options = url_options
  config.action_mailer.perform_caching = false
  config.action_mailer.deliver_later_queue_name = "mailers"

  next if Rails.env.test?

  if ENV["SMTP_ADDRESS"].present?
    starttls = ENV.fetch("SMTP_ENABLE_STARTTLS", "false") == "true"
    smtp = {
      address: ENV["SMTP_ADDRESS"],
      port: ENV.fetch("SMTP_PORT", 587).to_i,
      domain: ENV["SMTP_DOMAIN"].presence,
      user_name: ENV["SMTP_USERNAME"].presence,
      password: ENV["SMTP_PASSWORD"].presence,
      authentication: ENV["SMTP_AUTHENTICATION"].presence&.to_sym,
      enable_starttls_auto: starttls,
      enable_starttls: starttls ? nil : false,
      open_timeout: 10,
      read_timeout: 20
    }.compact
    # Only authenticate when credentials are configured (e.g. mailpit needs none).
    smtp.delete(:authentication) unless smtp[:user_name]

    config.action_mailer.delivery_method = :smtp
    config.action_mailer.smtp_settings = smtp
    config.action_mailer.raise_delivery_errors = true
  elsif Rails.env.development?
    config.action_mailer.delivery_method = :file
    config.action_mailer.file_settings = { location: Rails.root.join("tmp/mails") }
  else
    config.action_mailer.delivery_method = :logger_only
  end
end

# Minimal delivery method used when no SMTP server is configured in production.
class LoggerOnlyDelivery
  def initialize(_settings = {}); end

  def deliver!(mail)
    Rails.logger.warn("[mail] SMTP not configured; not delivering \"#{mail.subject}\" to #{Array(mail.to).size} recipient(s)")
  end
end
ActionMailer::Base.add_delivery_method :logger_only, LoggerOnlyDelivery
