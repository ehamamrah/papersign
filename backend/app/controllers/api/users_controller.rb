module Api
  # Team management (admin only).
  class UsersController < BaseController
    before_action :require_admin!

    def index
      render_data(User.order(:created_at, :id).map { |u| Serializer.user(u) })
    end

    def create
      user = User.new(user_params)
      user.password = params[:password].to_s
      validation_error!(user) unless user.save

      WelcomeMailer.welcome(user, current_user).deliver_later if boolean(params[:send_welcome_email])

      render_data(Serializer.user(user), status: :created)
    end

    def update
      user = User.find(params[:id])
      attrs = user_params.to_h

      if user == current_user && attrs.key?("role") && attrs["role"] != "admin"
        raise ApiError.forbidden("You cannot remove your own admin role")
      end

      user.assign_attributes(attrs)
      user.password = params[:password].to_s if params[:password].present?
      validation_error!(user) unless user.save

      user.sessions.delete_all if user.saved_change_to_password_digest? && user != current_user

      render_data(Serializer.user(user))
    end

    def destroy
      user = User.find(params[:id])
      raise ApiError.forbidden("You cannot delete your own account") if user == current_user

      User.transaction do
        # Documents are kept and reassigned to the admin performing the deletion.
        Document.where(owner_id: user.id).update_all(owner_id: current_user.id, updated_at: Time.current)
        user.destroy!
      end

      head :no_content
    end

    private

    def user_params
      permitted = params.permit(:name, :email, :role)
      if permitted.key?(:role) && !User::ROLES.include?(permitted[:role].to_s)
        raise ApiError.validation({ "role" => [ "must be admin or member" ] })
      end
      permitted
    end
  end
end
