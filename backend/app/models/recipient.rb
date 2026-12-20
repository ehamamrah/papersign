# A person asked to sign a document.
#
# Signing tokens: every recipient has a random per-recipient salt. The token is
# HMAC-SHA256(app secret, salt) (32 bytes, URL-safe base64), so the owner can
# always rebuild the link, but only the SHA-256 digest of the token is stored and
# used for lookups.
class Recipient < ApplicationRecord
  STATUSES = %w[pending sent viewed signed declined].freeze

  belongs_to :document, inverse_of: :recipients
  has_many :fields, dependent: :destroy, inverse_of: :recipient
  has_many :audit_events, dependent: :nullify

  enum :status, STATUSES.index_with(&:itself), validate: true

  normalizes :email, with: ->(email) { email.to_s.strip.downcase }
  normalizes :name, with: ->(name) { name.to_s.strip }

  validates :name, presence: true, length: { maximum: 120 }
  validates :email, presence: true, length: { maximum: 254 }, format: { with: User::EMAIL_FORMAT, allow_blank: true }
  validates :email, uniqueness: { scope: :document_id, message: "is already a recipient of this document" }, if: :email_changed?
  validates :signing_order, numericality: { only_integer: true, greater_than_or_equal_to: 1, less_than_or_equal_to: 100 }

  before_validation :assign_token, on: :create

  def self.token_key
    @token_key ||= Rails.application.key_generator.generate_key("papersign/recipient-signing-token", 32)
  end

  def self.token_for_salt(salt)
    Base64.urlsafe_encode64(OpenSSL::HMAC.digest("SHA256", token_key, salt), padding: false)
  end

  def self.digest(token)
    OpenSSL::Digest::SHA256.hexdigest(token.to_s)
  end

  def self.find_by_token(token)
    return if token.blank? || token.length > 128

    recipient = find_by(token_digest: digest(token))
    return unless recipient && ActiveSupport::SecurityUtils.secure_compare(recipient.signing_token, token)

    recipient
  end

  def signing_token
    self.class.token_for_salt(token_salt)
  end

  def signing_url
    "#{Rails.configuration.x.app_url}/sign/#{signing_token}"
  end

  def awaiting_signature?
    sent? || viewed?
  end

  private

  def assign_token
    self.token_salt ||= SecureRandom.hex(32)
    self.token_digest = self.class.digest(self.class.token_for_salt(token_salt))
  end
end
