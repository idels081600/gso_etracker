<?php

require_once __DIR__ . '/app_security.php';
require_once __DIR__ . '/api_helpers.php';
require_once __DIR__ . '/validators.php';
require_once __DIR__ . '/db_asset.php';
require_once __DIR__ . '/tent_tracking/tent_workflow.php';

asset_require_auth();
asset_require_post();

try {
    $id = input_int($_POST, 'id');
    mysqli_begin_transaction($conn);
    $record = db_fetch_one($conn, 'SELECT tent_no FROM tent WHERE id = ? FOR UPDATE', 'i', [$id]);
    if (!$record) {
        mysqli_commit($conn);
        api_response(true, 'Record was not found.', ['affected_rows' => 0]);
    }
    $tentIds = tent_parse_assignment_ids($record['tent_no'] ?? '');
    tent_lock_inventory_rows($conn, $tentIds);
    tent_assert_not_assigned_elsewhere($conn, $id, $tentIds);
    $stmt = db_execute($conn, 'DELETE FROM tent WHERE id = ?', 'i', [$id]);
    $affected = mysqli_stmt_affected_rows($stmt);
    mysqli_stmt_close($stmt);
    tent_release_inventory($conn, $tentIds);
    mysqli_commit($conn);

    api_response(true, $affected > 0 ? 'Record deleted successfully.' : 'Record was not found.', [
        'affected_rows' => $affected,
    ]);
} catch (InvalidArgumentException $error) {
    mysqli_rollback($conn);
    api_response(false, $error->getMessage(), [], 422);
} catch (Throwable $error) {
    mysqli_rollback($conn);
    api_database_error($error);
}
