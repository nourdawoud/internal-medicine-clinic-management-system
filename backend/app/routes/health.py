from flask import Blueprint, jsonify
from mysql.connector import Error

from backend.app.db import get_db_connection


health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute("SELECT 1")
        cursor.fetchone()
        cursor.close()
        return jsonify({"status": "ok", "database": "connected"}), 200
    except Error:
        return jsonify({"status": "error", "database": "unavailable"}), 503
    finally:
        if connection is not None and connection.is_connected():
            connection.close()
