# Emails sent to the document owner.
class OwnerMailer < ApplicationMailer
  def declined(recipient)
    @recipient = recipient
    @document = recipient.document
    @owner = @document.owner
    mail to: address_for(@owner.name, @owner.email),
         subject: "#{@recipient.name} declined to sign \"#{@document.title}\""
  end
end
