# Emails sent to recipients about a document they've been asked to sign.
class SigningRequestMailer < ApplicationMailer
  def request_signature(recipient)
    setup(recipient)
    @reminder = false
    mail to: address_for(@recipient.name, @recipient.email),
         from: from_on_behalf_of(@sender.name),
         reply_to: @sender.email,
         subject: "#{@sender.name} sent you \"#{@document.title}\" to sign",
         template_name: "request_signature"
  end

  def reminder(recipient)
    setup(recipient)
    @reminder = true
    mail to: address_for(@recipient.name, @recipient.email),
         from: from_on_behalf_of(@sender.name),
         reply_to: @sender.email,
         subject: "Reminder: please sign \"#{@document.title}\"",
         template_name: "request_signature"
  end

  # Takes plain values rather than records: a voided document may be deleted
  # before the email job runs, and the recipient still deserves to hear about it.
  def cancelled
    @recipient_name = params[:recipient_name]
    @title = params[:title]
    @sender_name = params[:sender_name]
    @reason = params[:reason]
    mail to: address_for(@recipient_name, params[:recipient_email]),
         from: from_on_behalf_of(@sender_name),
         reply_to: params[:sender_email],
         subject: "\"#{@title}\" has been cancelled"
  end

  private

  def setup(recipient)
    @recipient = recipient
    @document = recipient.document
    @sender = @document.owner
    @signing_url = recipient.signing_url
  end
end
