class User < ApplicationRecord
  ROLES = %w[admin member].freeze
  EMAIL_FORMAT = /\A[^@\s]+@[^@\s]+\.[^@\s]+\z/

  has_secure_password

  enum :role, { admin: "admin", member: "member" }, validate: true

  has_many :sessions, dependent: :delete_all
  has_many :documents, foreign_key: :owner_id, inverse_of: :owner, dependent: :restrict_with_exception

  normalizes :email, with: ->(email) { email.to_s.strip.downcase }
  normalizes :name, with: ->(name) { name.to_s.strip }

  validates :name, presence: true, length: { maximum: 120 }
  validates :email, presence: true, length: { maximum: 254 },
                    format: { with: EMAIL_FORMAT, allow_blank: true },
                    uniqueness: { case_sensitive: false }
  validates :password, length: { minimum: 8, maximum: 72 }, allow_nil: true
end
