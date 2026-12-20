module Api
  # PUT /documents/:id/fields replaces the whole field set of a draft.
  class FieldsController < BaseController
    PERMITTED = %i[id recipient_id field_type page x y width height required label].freeze
    NUMERIC = %w[page x y width height].freeze

    def replace
      document = find_document(params[:document_id])
      raise ActionController::ParameterMissing, :fields unless params.key?(:fields)

      inputs = params[:fields] || []
      raise ApiError.validation({ "fields" => [ "must be an array" ] }) unless inputs.is_a?(Array)

      document.with_lock do
        raise ApiError.invalid_state("Fields can only be changed while the document is a draft") unless document.draft?

        existing = document.fields.index_by(&:id)
        recipient_ids = document.recipients.pluck(:id).to_set
        errors = {}
        kept_ids = []

        records = inputs.each_with_index.map do |raw, index|
          input = raw.respond_to?(:permit) ? raw.permit(*PERMITTED).to_h : {}
          prefix = "fields[#{index}]"

          type_errors = NUMERIC.filter_map { |key| key unless numeric?(input[key]) }
          type_errors.each { |key| (errors["#{prefix}.#{key}"] ||= []) << "must be a number" }

          unless recipient_ids.include?(input["recipient_id"].to_i)
            (errors["#{prefix}.recipient_id"] ||= []) << "does not belong to this document"
          end
          unless Field::TYPES.include?(input["field_type"].to_s)
            (errors["#{prefix}.field_type"] ||= []) << "is not a valid field type"
          end

          field = if input["id"].present?
            existing[input["id"].to_i].tap do |f|
              (errors["#{prefix}.id"] ||= []) << "does not belong to this document" unless f
            end
          end
          field ||= document.fields.build
          kept_ids << field.id if field.persisted?

          next field if errors.keys.any? { |k| k.start_with?("#{prefix}.") }

          field.assign_attributes(
            recipient_id: input["recipient_id"].to_i,
            field_type: input["field_type"],
            page: input["page"].to_i,
            x: input["x"].to_f, y: input["y"].to_f,
            width: input["width"].to_f, height: input["height"].to_f,
            required: input.key?("required") && !input["required"].nil? ? boolean(input["required"]) : true,
            label: input["label"].presence
          )
          field.document = document
          if !Integer(input["page"].to_s, exception: false)
            (errors["#{prefix}.page"] ||= []) << "must be an integer"
          elsif field.invalid?
            field.errors.group_by_attribute.each do |attr, errs|
              errors["#{prefix}.#{attr}"] = errs.map(&:message)
            end
          end
          field
        end

        raise ApiError.validation(errors) if errors.any?

        document.fields.where.not(id: kept_ids).delete_all
        records.each(&:save!)
        document.touch
      end

      fields = document.fields.reload.includes(:recipient)
      render_data(fields.map { |f| Serializer.field(f) })
    end

    private

    def numeric?(value)
      value.is_a?(Numeric) || (value.is_a?(String) && Float(value, exception: false))
    end
  end
end
