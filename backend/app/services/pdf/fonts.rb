module Pdf
  # Registers a Unicode TrueType font (DejaVu Sans, vendored) so names in any
  # Latin/Greek/Cyrillic script render correctly. Falls back to Helvetica.
  module Fonts
    DIR = Rails.root.join("vendor/fonts")
    FAMILY = "DejaVuSans"

    module_function

    def register(pdf)
      regular = DIR.join("DejaVuSans.ttf")
      bold = DIR.join("DejaVuSans-Bold.ttf")
      if regular.exist? && bold.exist?
        pdf.font_families.update(FAMILY => { normal: regular.to_s, bold: bold.to_s })
        pdf.font(FAMILY)
      else
        pdf.font("Helvetica")
      end
    end
  end
end
