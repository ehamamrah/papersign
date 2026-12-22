#!/usr/bin/env bash
# Checks the module boundaries described in README.md ("Architecture"):
#   1. modules only depend on the modules they are allowed to;
#   2. platform depends on no module, and nothing depends on the composition root;
#   3. SQL touches a table only in the module that owns it;
#   4. a module's submodules stay private (mod.rs re-exports what is public).
# Needs only bash 3.2+, find, awk and grep. Exits 1 and lists every violation.
set -u
export LC_ALL=C
cd "$(dirname "$0")/.." || exit 2

# Adding a module or a table? Declare it here.
allowed_dependencies() {
  case "$1" in
    accounts)      echo "" ;;
    audit)         echo "" ;;
    documents)     echo "accounts audit" ;;
    signing)       echo "documents audit" ;;
    finalization)  echo "documents accounts audit" ;;
    notifications) echo "documents accounts audit" ;;
    *)             echo "UNKNOWN" ;;
  esac
}

table_owner() {
  case "$1" in
    users | sessions)                echo "modules/accounts" ;;
    audit_events)                    echo "modules/audit" ;;
    documents | recipients | fields) echo "modules/documents" ;;
    jobs)                            echo "platform/jobs" ;;
    *)                               echo "UNKNOWN" ;;
  esac
}

violations=0
fail() {
  echo "boundary violation: $1" >&2
  violations=$((violations + 1))
}

contains() { case " $1 " in *" $2 "*) return 0 ;; *) return 1 ;; esac; }

# The file on one line, without comments, so statements that span lines match.
flatten() {
  awk '{ sub(/^[ \t]*\/\/.*$/, ""); sub(/[ \t]\/\/ .*$/, ""); printf "%s ", $0 }' "$1" |
    awk '{ gsub(/[ \t\\]+/, " "); print }'
}

# Tables of a schema that exists: every CREATE TABLE in the migrations.
tables=$(cat migrations/*.sql | grep -oE 'CREATE TABLE (IF NOT EXISTS )?[a-z_]+' | awk '{ print $NF }' | sort -u)
[ -n "$tables" ] || { echo "no tables found in migrations/" >&2; exit 2; }
for table in $tables; do
  [ "$(table_owner "$table")" != UNKNOWN ] || fail "table '$table' has no owner in $0"
done
table_pattern=$(echo "$tables" | tr '\n' '|' | sed 's/|$//')

for dir in src/modules/*/; do
  module=$(basename "$dir")
  [ "$(allowed_dependencies "$module")" != UNKNOWN ] || fail "module '$module' has no dependency rule in $0"
  [ -f "$dir/mod.rs" ] || { fail "$dir has no mod.rs"; continue; }
  if grep -qE '^[ \t]*pub(\([a-z ]+\))? mod ' "$dir/mod.rs"; then
    fail "${dir}mod.rs exposes a submodule: keep it private and re-export what others need"
  fi
done

files=$(find src -name '*.rs' | sort)
[ -n "$files" ] || { echo "no sources found" >&2; exit 2; }
for file in $files; do
  code=$(flatten "$file")
  path=${file#src/}
  case "$path" in
    platform/jobs/* | platform/jobs.rs) unit=platform/jobs ;;
    platform/*) unit=platform ;;
    modules/mod.rs) unit=modules ;;
    modules/*) rest=${path#modules/}; unit="modules/${rest%%/*}" ;;
    *) unit=root ;;
  esac

  # --- dependencies
  used=$(echo "$code" | grep -oE '\bmodules ?:: ?(\{|\*|[a-z_]+)' | awk '{ gsub(/ /, ""); sub(/^modules::/, ""); print }' | sort -u)
  case "$unit" in
    platform | platform/jobs)
      [ -z "$used" ] || fail "$file: platform must not use modules ($(echo $used))" ;;
    modules/*)
      module=${unit#modules/}
      allowed=$(allowed_dependencies "$module")
      set -f
      for other in $used; do
        case "$other" in
          "{" | "*") fail "$file: import modules one by one as crate::modules::<name>::..." ;;
          "$module") ;;
          *) contains "$allowed" "$other" || fail "$file: '$module' must not depend on '$other'" ;;
        esac
      done
      set +f
      # `super::` must not climb out of the module and reach a sibling unnoticed.
      inner=${path#modules/"$module"/}
      depth=$(echo "$inner" | awk -F/ '{ print ($NF == "mod.rs") ? NF - 1 : NF }')
      climbs=$(echo "$code" | grep -oE '(super ?:: ?)+' | awk '{ n = gsub(/super/, ""); if (n > max) max = n } END { print max + 0 }')
      [ "$climbs" -le "$depth" ] || fail "$file: super:: leaves the module, use crate::modules::<name>" ;;
  esac
  if [ "$unit" != root ]; then
    if echo "$code" | grep -qE 'crate ?:: ?(app\b|\{[^;]*\bapp ?(::|,|\}))'; then
      fail "$file: only main.rs may use the composition root (crate::app)"
    fi
    if echo "$code" | grep -qE '\bmodules as |crate ?:: ?\{[^;]*\bmodules ?[,}]|use crate ?:: ?modules ?;'; then
      fail "$file: don't import or alias 'modules' itself, it hides dependencies"
    fi
  fi

  # --- table ownership
  touched=$(echo "$code" |
    grep -oE "\b(FROM|JOIN|INTO|UPDATE|TABLE|ONLY|USING|TRUNCATE) (public\.)?\"?($table_pattern)\b|\b($table_pattern)_id_seq\b" |
    awk '{ t = $NF; gsub(/"|public\.|_id_seq$/, "", t); print t }' | sort -u)
  for table in $touched; do
    owner=$(table_owner "$table")
    case "$unit" in
      "$owner") ;;
      *) fail "$file: SQL on '$table', which belongs to $owner" ;;
    esac
  done
done

if [ "$violations" -gt 0 ]; then
  echo "$violations boundary violation(s)" >&2
  exit 1
fi
echo "module boundaries ok"
