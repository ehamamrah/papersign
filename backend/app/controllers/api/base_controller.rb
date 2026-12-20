module Api
  # Base for every authenticated endpoint.
  class BaseController < ApplicationController
    include ActionController::HttpAuthentication::Token::ControllerMethods

    before_action :authenticate!

    attr_reader :current_session

    private

    def authenticate!
      token = token_from_header
      @current_session = Session.authenticate(token)
      raise ApiError.unauthorized("Your session has expired. Please sign in again.") unless @current_session
    end

    def token_from_header
      token, _options = ActionController::HttpAuthentication::Token.token_and_options(request)
      token
    end

    def current_user
      current_session&.user
    end

    def require_admin!
      raise ApiError.forbidden("Only administrators can do that") unless current_user.admin?
    end

    # Members can only reach their own documents; admins can reach every document.
    # Anything else is a 404, never a 403.
    def visible_documents
      Document.visible_to(current_user, current_user.admin? ? "all" : "mine")
    end

    def find_document(id = params[:id])
      visible_documents.find(id)
    end

    def boolean(value)
      ActiveModel::Type::Boolean.new.cast(value)
    end
  end
end
