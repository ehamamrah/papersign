# Production is same-origin (nginx proxies /api). Allow the Vite dev server in development only.
if Rails.env.development? && defined?(Rack::Cors)
  Rails.application.config.middleware.insert_before 0, Rack::Cors do
    allow do
      origins "http://localhost:5173", "http://127.0.0.1:5173"
      resource "/api/*",
        headers: :any,
        methods: %i[get post put patch delete options head],
        expose: %w[Content-Disposition]
    end
  end
end
