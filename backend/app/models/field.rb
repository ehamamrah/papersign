class Field < ApplicationRecord
  TYPES = %w[signature initials date text checkbox name email].freeze
  IMAGE_TYPES = %w[signature initials].freeze
  EPSILON = 1e-6

  belongs_to :document, inverse_of: :fields
  belongs_to :recipient, inverse_of: :fields

  # Not an Active Record enum: "name" and "email" would clash with generated methods.
  validates :field_type, inclusion: { in: TYPES, message: "is not a valid field type" }

  validates :page, numericality: { only_integer: true, greater_than_or_equal_to: 1 }
  validates :x, :y, numericality: { greater_than_or_equal_to: 0, less_than_or_equal_to: 1 }
  validates :width, :height, numericality: { greater_than: 0, less_than_or_equal_to: 1 }
  validates :label, length: { maximum: 120 }
  validate :fits_on_page
  validate :page_exists
  validate :recipient_belongs_to_document

  def image_field?
    IMAGE_TYPES.include?(field_type)
  end

  TYPES.each do |type|
    define_method(:"#{type}_field?") { field_type == type }
  end

  def filled?
    if checkbox_field?
      value == "true"
    else
      value.present?
    end
  end

  private

  def fits_on_page
    return unless x.is_a?(Numeric) && width.is_a?(Numeric) && y.is_a?(Numeric) && height.is_a?(Numeric)

    errors.add(:width, "x + width must be at most 1") if x + width > 1 + EPSILON
    errors.add(:height, "y + height must be at most 1") if y + height > 1 + EPSILON
  end

  def page_exists
    return unless document && page.is_a?(Integer)

    errors.add(:page, "must be between 1 and #{document.page_count}") if page > document.page_count
  end

  def recipient_belongs_to_document
    return unless recipient

    errors.add(:recipient_id, "does not belong to this document") if recipient.document_id != document_id
  end
end
