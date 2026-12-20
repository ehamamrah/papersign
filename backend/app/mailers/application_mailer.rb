class ApplicationMailer < ActionMailer::Base
  default from: -> { Rails.configuration.x.mail_from }
  layout "mailer"

  helper_method :app_url

  private

  def app_url
    Rails.configuration.x.app_url
  end

  # "Jane Doe via PaperSign <no-reply@example.com>" so recipients see who is asking.
  def from_on_behalf_of(name)
    address = Mail::Address.new(Rails.configuration.x.mail_from)
    address.display_name = "#{name} via PaperSign"
    address.format
  rescue Mail::Field::ParseError
    Rails.configuration.x.mail_from
  end

  def address_for(name, email)
    address = Mail::Address.new(email)
    address.display_name = name
    address.format
  end
end
