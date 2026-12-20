module Api
  # First-run setup: creates the first admin while the instance has no users.
  class SetupController < ApplicationController
    rate_limit to: 10, within: 1.minute, only: :create, with: -> { render_rate_limited }

    def show
      render_data({ needs_setup: !User.exists? })
    end

    def create
      user = nil
      User.transaction do
        # Serialize concurrent setup attempts so only one admin can be created.
        User.connection.execute("LOCK TABLE users IN EXCLUSIVE MODE")
        raise ApiError.forbidden("Setup has already been completed") if User.exists?

        user = User.new(setup_params.merge(role: "admin"))
        validation_error!(user) unless user.save
      end

      session = Session.start!(user: user, request: request)
      render_data({ token: session.token, user: Serializer.user(user) }, status: :created)
    end

    private

    def setup_params
      params.permit(:name, :email, :password).tap do |p|
        p[:password] = p[:password].to_s
      end
    end
  end
end
