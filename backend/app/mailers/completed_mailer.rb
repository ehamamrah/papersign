# Sent to the owner and every signer once the signed PDF is ready.
class CompletedMailer < ApplicationMailer
  ATTACHMENT_LIMIT = 10.megabytes

  # recipient is nil when emailing the owner.
  def completed(document, recipient = nil)
    @document = document
    @recipient = recipient
    @owner = document.owner
    @name = recipient ? recipient.name : @owner.name
    @link = recipient ? recipient.signing_url : app_url
    @signers = document.recipients.to_a
    @attached = document.signed_file.byte_size < ATTACHMENT_LIMIT

    attachments[document.signed_file_name] = { mime_type: "application/pdf", content: document.signed_file.download } if @attached

    to = recipient ? address_for(recipient.name, recipient.email) : address_for(@owner.name, @owner.email)
    mail to: to, subject: "Completed: \"#{document.title}\" has been signed by everyone"
  end
end
