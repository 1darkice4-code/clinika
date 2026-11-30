-- Специалисты в CRM не входят: протокол процедуры заполняет администратор
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('protocols.read', 'protocols.write')
WHERE r."code" = 'ADMIN'
ON CONFLICT DO NOTHING;
