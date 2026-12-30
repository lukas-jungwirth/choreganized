-- The member palette, darkened until a white initial reads on it (→ DECISIONS #398).
-- The hex is stored, so every row moves to its colour's new shade. Indigo is unchanged.
UPDATE `members` SET `color` = CASE upper(`color`)
	WHEN '#5F8D72' THEN '#538066'
	WHEN '#C67C51' THEN '#AC6439'
	WHEN '#5C7FA3' THEN '#57799D'
	WHEN '#D69B4A' THEN '#A36B0A'
	WHEN '#9A6B8F' THEN '#96688B'
	WHEN '#478A8C' THEN '#3D8183'
	WHEN '#B9666F' THEN '#B05E68'
END
WHERE upper(`color`) IN ('#5F8D72', '#C67C51', '#5C7FA3', '#D69B4A', '#9A6B8F', '#478A8C', '#B9666F');
--> statement-breakpoint
UPDATE `ledger_people` SET `color` = CASE upper(`color`)
	WHEN '#5F8D72' THEN '#538066'
	WHEN '#C67C51' THEN '#AC6439'
	WHEN '#5C7FA3' THEN '#57799D'
	WHEN '#D69B4A' THEN '#A36B0A'
	WHEN '#9A6B8F' THEN '#96688B'
	WHEN '#478A8C' THEN '#3D8183'
	WHEN '#B9666F' THEN '#B05E68'
END
WHERE upper(`color`) IN ('#5F8D72', '#C67C51', '#5C7FA3', '#D69B4A', '#9A6B8F', '#478A8C', '#B9666F');
