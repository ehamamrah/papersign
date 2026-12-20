module Pdf
  # Draws every submitted field value onto the original PDF.
  #
  # Field geometry is normalized to the page's CropBox as displayed (top-left
  # origin, /Rotate applied, like pdf.js). For each page we build a Prawn overlay
  # whose content is drawn in that display space and transformed into the page's
  # unrotated user space with a single `cm`, then merge it on top of the original
  # page with CombinePDF.
  class Stamper
    TEXT_COLOR = "111827"
    MIN_FONT = 4
    MAX_FONT = 14

    PageGeometry = Struct.new(:llx, :lly, :urx, :ury, :rotation, keyword_init: true) do
      def width = urx - llx
      def height = ury - lly
      def display_width = rotation.in?([ 90, 270 ]) ? height : width
      def display_height = rotation.in?([ 90, 270 ]) ? width : height

      # Maps display space (origin bottom-left of the page as shown, y up) to user space.
      def matrix
        case rotation
        when 90 then [ 0, 1, -1, 0, urx, lly ]
        when 180 then [ -1, 0, 0, -1, urx, ury ]
        when 270 then [ 0, -1, 1, 0, llx, ury ]
        else [ 1, 0, 0, 1, llx, lly ]
        end
      end
    end

    def initialize(document)
      @document = document
    end

    # Returns a CombinePDF::PDF with all values stamped.
    def call
      pdf = CombinePDF.parse(@document.original_file.download, allow_optional_content: true)
      fields_by_page = @document.fields.includes(:recipient).select { |f| f.value.present? }.group_by(&:page)

      pdf.pages.each_with_index do |page, index|
        fields = fields_by_page[index + 1]
        next if fields.blank?

        geometry = geometry_for(page)
        overlay = CombinePDF.parse(render_overlay(geometry, fields)).pages.first
        page << overlay
      end

      pdf
    end

    private

    def geometry_for(page)
      media = box(page[:MediaBox]) || [ 0, 0, 612, 792 ]
      crop = box(page[:CropBox]) || media
      # Like pdf.js, the visible box is the CropBox clipped to the MediaBox.
      llx = [ crop[0], media[0] ].max
      lly = [ crop[1], media[1] ].max
      urx = [ crop[2], media[2] ].min
      ury = [ crop[3], media[3] ].min
      llx, lly, urx, ury = media if urx <= llx || ury <= lly

      rotate = page[:Rotate]
      rotate = rotate[:referenced_object] if rotate.is_a?(Hash)
      rotation = (rotate.is_a?(Numeric) ? rotate.to_i : 0) % 360
      rotation = 0 unless [ 0, 90, 180, 270 ].include?(rotation)

      PageGeometry.new(llx: llx, lly: lly, urx: urx, ury: ury, rotation: rotation)
    end

    def box(value)
      value = value[:referenced_object] if value.is_a?(Hash) && value[:referenced_object]
      return unless value.is_a?(Array) && value.size == 4

      numbers = value.map { |v| v.is_a?(Hash) && v[:referenced_object] ? v[:referenced_object] : v }
      return unless numbers.all?(Numeric)

      x1, y1, x2, y2 = numbers.map(&:to_f)
      [ [ x1, x2 ].min, [ y1, y2 ].min, [ x1, x2 ].max, [ y1, y2 ].max ]
    end

    def render_overlay(geometry, fields)
      w = geometry.display_width
      h = geometry.display_height

      prawn = Prawn::Document.new(page_size: [ geometry.urx, geometry.ury ].map { |v| [ v, 1 ].max }, margin: 0, skip_page_creation: false, info: {})
      Fonts.register(prawn)
      prawn.fill_color TEXT_COLOR
      prawn.stroke_color TEXT_COLOR

      prawn.transformation_matrix(*geometry.matrix) do
        fields.each do |field|
          rect = {
            x: field.x * w,
            top: h - (field.y * h), # Prawn's y axis points up.
            width: field.width * w,
            height: field.height * h
          }
          draw_field(prawn, field, rect)
        end
      end

      prawn.render
    end

    def draw_field(prawn, field, rect)
      case field.field_type
      when "signature", "initials" then draw_image(prawn, field.value, rect)
      when "checkbox" then draw_check(prawn, rect) if field.value == "true"
      else draw_text(prawn, field.value, rect, multiline: field.text_field?)
      end
    rescue StandardError => e
      Rails.logger.error("[stamper] field #{field.id} (#{field.field_type}) could not be drawn: #{e.class}: #{e.message}")
      raise
    end

    def draw_image(prawn, data_url, rect)
      bytes = Base64.decode64(data_url.sub(%r{\Adata:image/png;base64,}, ""))
      info = Prawn::Images::PNG.new(bytes)
      scale = [ rect[:width] / info.width.to_f, rect[:height] / info.height.to_f ].min
      img_w = info.width * scale
      img_h = info.height * scale
      x = rect[:x] + (rect[:width] - img_w) / 2.0
      top = rect[:top] - (rect[:height] - img_h) / 2.0
      prawn.image StringIO.new(bytes), at: [ x, top ], width: img_w, height: img_h
    end

    def draw_text(prawn, text, rect, multiline:)
      pad_x = [ rect[:width] * 0.03, 2 ].min
      pad_y = [ rect[:height] * 0.08, 1.5 ].min
      box_w = [ rect[:width] - 2 * pad_x, 1 ].max
      box_h = [ rect[:height] - 2 * pad_y, 1 ].max
      size = (rect[:height] * 0.62).clamp(MIN_FONT, MAX_FONT)

      if multiline
        size = [ size, 11 ].min if rect[:height] > 30
        prawn.text_box text.to_s, at: [ rect[:x] + pad_x, rect[:top] - pad_y ], width: box_w, height: box_h,
                                  size: size, min_font_size: MIN_FONT, overflow: :shrink_to_fit, valign: :top
      else
        # One line, vertically centered, shrunk until it fits the width.
        line = text.to_s.gsub(/\s+/, " ").strip
        natural = prawn.width_of(line, size: 1)
        size = [ size, box_w / natural ].min if natural.positive?
        size = [ size, MIN_FONT ].max
        line_h = size * 1.25
        top = rect[:top] - (rect[:height] - line_h) / 2.0
        prawn.text_box line, at: [ rect[:x] + pad_x, top ], width: box_w, height: line_h,
                             size: size, overflow: :truncate, single_line: true, valign: :center
      end
    end

    # A vector check mark centered in the box (crisp at any zoom, no font needed).
    def draw_check(prawn, rect)
      side = [ rect[:width], rect[:height] ].min * 0.8
      x0 = rect[:x] + (rect[:width] - side) / 2.0
      top = rect[:top] - (rect[:height] - side) / 2.0
      prawn.save_graphics_state do
        prawn.line_width = [ side * 0.12, 0.6 ].max
        prawn.cap_style :round
        prawn.join_style :round
        prawn.stroke do
          prawn.move_to x0 + side * 0.12, top - side * 0.55
          prawn.line_to x0 + side * 0.40, top - side * 0.85
          prawn.line_to x0 + side * 0.90, top - side * 0.15
        end
      end
    end
  end
end
