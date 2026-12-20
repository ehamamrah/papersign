module Pdf
  # Renders the audit certificate appended to every signed PDF.
  class Certificate
    ACCENT = "2B59C3"
    MUTED = "6B7280"
    DARK = "111827"
    BORDER = "E5E7EB"

    ACTION_LABELS = {
      "document_created" => "Document uploaded",
      "document_sent" => "Sent for signature",
      "document_voided" => "Voided",
      "document_completed" => "All parties signed",
      "email_sent" => "Signing request emailed",
      "reminder_sent" => "Reminder emailed",
      "recipient_viewed" => "Viewed",
      "recipient_signed" => "Signed",
      "recipient_declined" => "Declined",
      "signed_file_generated" => "Signed PDF generated"
    }.freeze

    def initialize(document, original_sha256:, stamped_sha256:)
      @document = document
      @original_sha256 = original_sha256
      @stamped_sha256 = stamped_sha256
    end

    # Returns the certificate as PDF bytes (one or more A4 pages).
    def render
      pdf = Prawn::Document.new(page_size: "A4", margin: [ 48, 48, 56, 48 ],
                                info: { Title: "Certificate of completion", Creator: "PaperSign" })
      Fonts.register(pdf)
      pdf.default_leading 1

      header(pdf)
      summary(pdf)
      signers(pdf)
      event_log(pdf)
      footer(pdf)

      pdf.render
    end

    private

    def header(pdf)
      pdf.fill_color ACCENT
      pdf.fill_rectangle [ 0, pdf.cursor ], 10, 10
      pdf.fill_color DARK
      pdf.draw_text "PaperSign", at: [ 16, pdf.cursor - 9 ], size: 11, style: :bold
      pdf.move_down 30
      pdf.text "Certificate of Completion", size: 22, style: :bold, color: DARK
      pdf.move_down 4
      pdf.text "This page is part of the signed document and records how and when it was signed.",
               size: 9.5, color: MUTED
      pdf.move_down 18
    end

    def summary(pdf)
      rows = [
        [ "Document", esc(@document.title) ],
        [ "Document ID", @document.id.to_s ],
        [ "Original file", esc("#{@document.file_name} (#{@document.page_count} #{'page'.pluralize(@document.page_count)})") ],
        [ "Sender", esc("#{@document.owner.name} <#{@document.owner.email}>") ],
        [ "Sent", fmt(@document.sent_at) ],
        [ "Completed", fmt(@document.completed_at) ],
        [ "Signing order", @document.sequential_signing ? "Sequential" : "Any order" ],
        [ "Original SHA-256", mono(@original_sha256) ],
        [ "Signed pages SHA-256", mono(@stamped_sha256) ]
      ]
      pdf.table(rows, width: pdf.bounds.width, cell_style: { size: 9, borders: [ :bottom ], border_color: BORDER,
                                                               padding: [ 5, 6, 5, 0 ], inline_format: true }) do |t|
        t.column(0).width = 130
        t.column(0).font_style = :bold
        t.column(0).text_color = MUTED
      end
      pdf.move_down 4
      pdf.text "\"Signed pages SHA-256\" is the digest of the signed document pages before this certificate was appended. " \
               "The digest of the complete file is recorded by PaperSign and included in the completion email.",
               size: 7.5, color: MUTED
      pdf.move_down 20
    end

    def signers(pdf)
      section(pdf, "Signers")
      @document.recipients.each do |recipient|
        # Keep each signer's block on one page.
        pdf.start_new_page if pdf.cursor < 125
        data = [
          [ { content: "<b>#{esc(recipient.name)}</b>  <color rgb='#{MUTED}'>#{esc(recipient.email)}</color>", colspan: 2 } ],
          [ "Status", recipient.status.capitalize ],
          [ "Signing order", recipient.signing_order.to_s ],
          [ "Email sent", fmt(recipient.sent_at) ],
          [ "Viewed", fmt(recipient.viewed_at) ],
          [ "Signed", fmt(recipient.signed_at) ],
          [ "IP address", esc(recipient.signed_ip.presence || "-") ],
          [ "User agent", esc(recipient.signed_user_agent.presence || "-") ]
        ]
        pdf.table(data, width: pdf.bounds.width,
                        cell_style: { size: 8.5, borders: [], padding: [ 2.5, 6, 2.5, 8 ], inline_format: true }) do |t|
          t.row(0).size = 10
          t.row(0).padding = [ 6, 6, 4, 8 ]
          t.row(0).background_color = "F3F4F6"
          t.column(0).width = 110
          t.rows(1..-1).column(0).text_color = MUTED
        end
        pdf.move_down 10
      end
      pdf.move_down 8
    end

    def event_log(pdf)
      pdf.start_new_page if pdf.cursor < 150
      section(pdf, "Audit trail")
      rows = [ [ "Time (UTC)", "Event", "By", "IP address" ] ]
      @document.audit_events.each do |event|
        rows << [
          event.created_at.utc.strftime("%Y-%m-%d %H:%M:%S"),
          event_label(event),
          [ event.actor_name, event.actor_email ].compact.join("\n").presence || "PaperSign",
          event.ip_address.presence || "-"
        ]
      end
      pdf.table(rows, header: true, width: pdf.bounds.width,
                      cell_style: { size: 8, borders: [ :bottom ], border_color: BORDER, padding: [ 4, 5, 4, 5 ] }) do |t|
        t.row(0).font_style = :bold
        t.row(0).text_color = MUTED
        t.row(0).background_color = "F3F4F6"
        t.column(0).width = 100
        t.column(3).width = 86
      end
    end

    def footer(pdf)
      pdf.repeat(:all, dynamic: true) do
        pdf.bounding_box([ 0, -14 ], width: pdf.bounds.width, height: 20) do
          pdf.text "PaperSign certificate for document ##{@document.id}  ·  page #{pdf.page_number} of #{pdf.page_count}",
                   size: 7.5, color: MUTED, align: :center
        end
      end
    end

    def section(pdf, title)
      pdf.text title, size: 13, style: :bold, color: DARK
      pdf.move_down 2
      pdf.stroke_color ACCENT
      pdf.line_width 1.2
      pdf.stroke_horizontal_line 0, 28
      pdf.move_down 10
    end

    def event_label(event)
      label = ACTION_LABELS.fetch(event.action, event.action.humanize)
      meta = event.metadata || {}
      if meta["recipient_email"].present? && event.action.in?(%w[email_sent reminder_sent])
        label += "\nto #{meta['recipient_name']} <#{meta['recipient_email']}>"
      end
      label += "\nReason: #{meta['reason']}" if meta["reason"].present?
      label += "\nSHA-256 #{meta['sha256'].first(16)}…" if meta["sha256"].present?
      label
    end

    def fmt(time)
      time ? time.utc.strftime("%Y-%m-%d %H:%M:%S UTC") : "-"
    end

    def mono(hex)
      # Break the 64-char digest into two lines so it never overflows.
      "<font size='8'>#{hex.to_s.scan(/.{1,32}/).join("\n")}</font>"
    end

    def esc(text)
      ERB::Util.html_escape(text.to_s)
    end
  end
end

