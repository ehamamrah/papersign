class WelcomeMailer < ApplicationMailer
  def welcome(user, invited_by)
    @user = user
    @invited_by = invited_by
    mail to: address_for(user.name, user.email),
         reply_to: invited_by.email,
         subject: "#{invited_by.name} added you to PaperSign"
  end
end
