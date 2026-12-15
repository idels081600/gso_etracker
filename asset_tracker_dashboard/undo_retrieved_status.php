<?php

require_once __DIR__ . '/app_security.php';
require_once __DIR__ . '/api_helpers.php';
require_once __DIR__ . '/validators.php';
require_once __DIR__ . '/db_asset.php';
require_once __DIR__ . '/tent_tracking/tent_workflow.php';

asset_require_auth();
asset_require_post();

try {
    $tentId = input_int($_POST, 'tent_Id');
    mysqli_begin_transaction($conn);
    $record = db_fetch_one($conn, 'SELECT tent_no FROM tent WHERE id = ? FOR UPDATE', 'i', [$tentId]);
    if (!$record) {
        throw new InvalidArgumentException('Tent request was not found.');
    }
    $tentIds = tent_parse_assignment_ids($record['tent_no'] ?? '');
    if ($tentIds === []) {
        throw new InvalidArgumentException('The request has no assigned tents.');
    }
    tent_lock_inventory_rows($conn, $tentIds);
    tent_update_inventory_statuses($conn, $tentIds, 'For Retrieval');
    $stmt = db_execute($conn, "UPDATE tent SET status = 'For Retrieval' WHERE id = ?", 'i', [$tentId]);
    mysqli_stmt_close($stmt);
    mysqli_commit($conn);
    api_response(true, 'Status updated successfully.');
} catch (InvalidArgumentException $error) {
    mysqli_rollback($conn);
    api_response(false, $error->getMessage(), [], 422);
} catch (Throwable $error) {
    mysqli_rollback($conn);
    api_database_error($error);
}
