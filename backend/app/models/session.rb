# An API bearer token. Only the SHA-256 digest of the token is stored.
class Session < ApplicationRecord
  LIFETIME = 30.days
  TOUCH_INTERVAL = 5.minutes

  belongs_to :user

  attr_reader :token

  scope :active, -> { where("expires_at > ?", Time.current) }

  def self.digest(token)
    OpenSSL::Digest::SHA256.hexdigest(token.to_s)
  end

  def self.start!(user:, request:)
    token = SecureRandom.urlsafe_base64(32)
    session = user.sessions.create!(
      token_digest: digest(token),
      expires_at: LIFETIME.from_now,
      last_used_at: Time.current,
      ip_address: request.remote_ip,
      user_agent: request.user_agent.to_s.truncate(255)
    )
    session.instance_variable_set(:@token, token)
    session
  end

  # Finds the active session for a presented bearer token.
  def self.authenticate(token)
    return if token.blank?

    session = active.includes(:user).find_by(token_digest: digest(token))
    return unless session && ActiveSupport::SecurityUtils.secure_compare(session.token_digest, digest(token))

    session.touch_last_used!
    session
  end

  def touch_last_used!
    return if last_used_at && last_used_at > TOUCH_INTERVAL.ago

    update_column(:last_used_at, Time.current)
  end
end
