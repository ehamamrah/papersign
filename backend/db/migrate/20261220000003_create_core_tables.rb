class CreateCoreTables < ActiveRecord::Migration[8.1]
  def change
    create_table :users do |t|
      t.string :name, null: false
      t.string :email, null: false
      t.string :password_digest, null: false
      t.string :role, null: false, default: "member"
      t.timestamps
    end
    add_index :users, :email, unique: true

    create_table :sessions do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :token_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :last_used_at
      t.string :ip_address
      t.string :user_agent
      t.timestamps
    end
    add_index :sessions, :token_digest, unique: true

    create_table :documents do |t|
      t.references :owner, null: false, foreign_key: { to_table: :users }
      t.string :title, null: false
      t.text :message
      t.string :status, null: false, default: "draft"
      t.boolean :sequential_signing, null: false, default: false
      t.integer :page_count, null: false
      t.datetime :sent_at
      t.datetime :completed_at
      t.datetime :voided_at
      t.string :void_reason
      t.string :signed_file_sha256
      t.timestamps
    end
    add_index :documents, :status
    add_index :documents, :created_at

    create_table :recipients do |t|
      t.references :document, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :email, null: false
      t.integer :signing_order, null: false, default: 1
      t.string :status, null: false, default: "pending"
      t.string :token_salt, null: false
      t.string :token_digest, null: false
      t.datetime :sent_at
      t.datetime :viewed_at
      t.datetime :signed_at
      t.datetime :declined_at
      t.string :decline_reason
      t.string :signed_ip
      t.string :signed_user_agent
      t.timestamps
    end
    add_index :recipients, :token_digest, unique: true

    create_table :fields do |t|
      t.references :document, null: false, foreign_key: { on_delete: :cascade }
      t.references :recipient, null: false, foreign_key: { on_delete: :cascade }
      t.string :field_type, null: false
      t.integer :page, null: false
      t.float :x, null: false
      t.float :y, null: false
      t.float :width, null: false
      t.float :height, null: false
      t.boolean :required, null: false, default: true
      t.string :label
      t.text :value
      t.timestamps
    end

    create_table :audit_events do |t|
      t.references :document, null: false, foreign_key: { on_delete: :cascade }
      t.references :recipient, foreign_key: { on_delete: :nullify }
      t.references :user, foreign_key: { on_delete: :nullify }
      t.string :action, null: false
      t.string :actor_name
      t.string :actor_email
      t.string :ip_address
      t.string :user_agent
      t.jsonb :metadata, null: false, default: {}
      t.datetime :created_at, null: false
    end
    add_index :audit_events, [ :document_id, :created_at ]
  end
end
