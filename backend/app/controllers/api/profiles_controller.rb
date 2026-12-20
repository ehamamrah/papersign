module Api
  class ProfilesController < BaseController
    def update
      user = current_user
      attrs = params.permit(:name, :email, :password).to_h.symbolize_keys
      attrs.delete(:password) if attrs[:password].nil?

      changing_email = attrs.key?(:email) && attrs[:email].to_s.strip.downcase != user.email
      changing_password = attrs.key?(:password)

      if (changing_email || changing_password) && !user.authenticate(params[:current_password].to_s)
        raise ApiError.validation({ "current_password" => [ "is incorrect" ] })
      end

      attrs[:password] = attrs[:password].to_s if changing_password
      user.assign_attributes(attrs)
      validation_error!(user) unless user.save

      # Changing the password signs out every other session.
      user.sessions.where.not(id: current_session.id).delete_all if changing_password

      render_data(Serializer.user(user))
    end
  end
end
