class Document < ApplicationRecord
  STATUSES = %w[draft sent completed declined voided].freeze

  belongs_to :owner, class_name: "User", inverse_of: :documents
  has_many :recipients, -> { order(:signing_order, :id) }, dependent: :destroy, inverse_of: :document
  has_many :fields, -> { order(:page, :y, :x, :id) }, dependent: :destroy, inverse_of: :document
  has_many :audit_events, -> { order(:created_at, :id) }, dependent: :delete_all, inverse_of: :document

  has_one_attached :original_file
  has_one_attached :signed_file

  enum :status, STATUSES.index_with(&:itself), validate: true

  normalizes :title, with: ->(title) { title.to_s.strip }
  normalizes :message, with: ->(message) { message.to_s.strip.presence }

  validates :title, presence: true, length: { maximum: 200 }
  validates :message, length: { maximum: 2000 }
  validates :page_count, numericality: { only_integer: true, greater_than: 0 }

  # Members only ever see their own documents. Admins see everything with scope=all.
  def self.visible_to(user, scope = "mine")
    if user.admin? && scope.to_s == "all"
      all
    else
      where(owner_id: user.id)
    end
  end

  def self.search(query)
    return all if query.blank?

    pattern = "%#{sanitize_sql_like(query.strip)}%"
    recipient_match = Recipient.where("recipients.document_id = documents.id")
                               .where("recipients.name ILIKE :p OR recipients.email ILIKE :p", p: pattern)
    where("documents.title ILIKE :p", p: pattern).or(where(recipient_match.arel.exists))
  end

  def deletable?
    draft? || voided? || declined?
  end

  def has_signed_file?
    signed_file.attached? && signed_file_sha256.present?
  end

  def file_name
    original_file.attached? ? original_file.filename.to_s : "#{title}.pdf"
  end

  def file_size
    original_file.attached? ? original_file.byte_size : 0
  end

  def signed_file_name
    base = title.parameterize.presence || "document"
    "#{base}-signed.pdf"
  end
end
