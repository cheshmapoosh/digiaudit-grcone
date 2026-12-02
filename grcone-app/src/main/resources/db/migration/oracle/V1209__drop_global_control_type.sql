-- Keep every existing value recoverable from the same control's revision history.
declare
    missing_count number;
begin
    select count(*) into missing_count
      from global_control g
     where g.control_type is not null
       and not exists (
           select 1
             from masterdata_revision_content c
            where c.profile_id = g.profile_id
              and c.entity_type = 'GLOBAL_CONTROL'
              and c.entity_id = g.id
              and (json_value(c.after_snapshot, '$.controlType') = g.control_type
                   or json_value(c.before_snapshot, '$.controlType') = g.control_type)
       );

    if missing_count > 0 then
        raise_application_error(-20089, 'GLOBAL_CONTROL_TYPE_HISTORY_MISSING: ' || missing_count ||
            ' stored values have no matching Global Control revision');
    end if;
end;
/

alter table global_control drop column control_type;
