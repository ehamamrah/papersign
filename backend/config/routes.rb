Rails.application.routes.draw do
  # Container health check (200 once the app has booted).
  get "up" => "rails/health#show", as: :rails_health_check

  scope :api, module: :api, defaults: { format: :json } do
    get "setup", to: "setup#show"
    post "setup", to: "setup#create"

    post "auth/login", to: "auth#login"
    delete "auth/logout", to: "auth#logout"
    get "auth/me", to: "auth#me"

    patch "profile", to: "profiles#update"

    resources :users, only: %i[index create update destroy]

    resources :documents, only: %i[index create show update destroy] do
      member do
        get :file
        get :signed_file
        post :send, action: :deliver, as: :deliver
        post :void
        get :audit_events
      end

      resources :recipients, only: %i[create update destroy], param: :recipient_id do
        post :remind, on: :member
      end
      put "fields", to: "fields#replace"
    end

    scope "sign/:token", controller: :signing, as: :signing do
      get "/", action: :show
      get "file", action: :file
      get "signed_file", action: :signed_file
      post "complete", action: :complete
      post "decline", action: :decline
    end
  end

  match "api/*path", to: "application#route_not_found", via: :all
end
