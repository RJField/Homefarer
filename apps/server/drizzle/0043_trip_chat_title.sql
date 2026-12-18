-- Shopping trip chats are now called "Robin's Shopping Trip" instead of "Robin's shop". Rename the ones already made.
-- kind is compared as text: on a new database every migration runs in one transaction, and "trip" was only just added to the enum.
UPDATE chat SET title = left(title, length(title) - length('''s shop')) || '''s Shopping Trip' WHERE kind::text = 'trip' AND title LIKE '%''s shop';
