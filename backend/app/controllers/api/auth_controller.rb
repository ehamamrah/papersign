module Api
  class AuthController < BaseController
    skip_before_action :authenticate!, only: :login

    rate_limit to: 10, within: 3.minutes, only: :login, with: -> { render_rate_limited }
    rate_limit to: 20, within: 1.hour, only: :login, name: "login-by-email",
               by: -> { params[:email].to_s.strip.downcase.presence || request.remote_ip },
               with: -> { render_rate_limited }

    def login
      user = User.find_by(email: params[:email].to_s.strip.downcase)
      if user&.authenticate(params[:password].to_s)
        session = Session.start!(user: user, request: request)
        render_data({ token: session.token, user: Serializer.user(user) })
      else
        # Run bcrypt anyway so response time doesn't reveal whether the email exists.
        BCrypt::Password.create("timing-equalizer") unless user
        raise ApiError.unauthorized("Invalid email or password")
      end
    end

    def logout
      current_session.destroy!
      head :no_content
    end

    def me
      render_data(Serializer.user(current_user))
    end
  end
end
