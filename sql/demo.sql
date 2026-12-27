USE trvp_012;

-- Сколько объектов в отделе
SELECT (SELECT COUNT(*) FROM profiles) AS profiles,
       (SELECT COUNT(*) FROM managers) AS managers,
       (SELECT COUNT(*) FROM clients) AS legal_entities;

-- Фактическая загрузка менеджеров и остаток свободных мест
SELECT m.id, m.full_name AS manager, p.name AS profile,
       COUNT(c.id) AS clients, s.client_limit AS capacity,
       s.client_limit - COUNT(c.id) AS free_places
FROM managers AS m
JOIN profiles AS p ON p.id = m.profile_id
CROSS JOIN settings AS s
LEFT JOIN clients AS c ON c.manager_id = m.id
WHERE s.id = 1
GROUP BY m.id, m.full_name, p.name, s.client_limit
ORDER BY p.name, clients, m.id;

-- Добавьте «Маяк» через браузер и выполните запрос повторно после перевода
SELECT c.id, c.legal_form, c.name, p.name AS profile, m.full_name AS manager
FROM clients AS c
JOIN profiles AS p ON p.id = c.profile_id
JOIN managers AS m ON m.id = c.manager_id
WHERE c.name = 'Маяк';

-- Сколько менеджеров в каждом профиле
SELECT p.id, p.name AS profile, COUNT(m.id) AS managers
FROM profiles AS p
LEFT JOIN managers AS m ON m.profile_id = p.id
GROUP BY p.id, p.name
ORDER BY p.id;
